// Lab check for the Settings page (popup.js openSettings / closeSettings): gear and Back return to the same tab and scroll.
// usage: node tools/layout/settings-check.mjs <node_modules with playwright> <extension folder> <screenshot folder>
// lab only: playwright Chromium, throwaway profile. Style tab → gear → gear / Back: same tab, same scroll.
import { createRequire } from "node:module"; import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const [pwDir, ext, out] = process.argv.slice(2);
const { chromium } = createRequire(path.resolve(pwDir) + "/")("playwright");
const prof = fs.mkdtempSync(path.join(os.tmpdir(), "sv-set-"));
const ctx = await chromium.launchPersistentContext(prof, { channel: "chromium", headless: true, args: ["--disable-extensions-except=" + ext, "--load-extension=" + ext] });
let bad = 0; const check = (n, ok, d) => { if (!ok) bad++; console.log((ok ? "PASS " : "FAIL ") + n + (d != null ? "  (" + d + ")" : "")); };
try {
  const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent("serviceworker");
  const id = new URL(sw.url()).host;
  await sw.evaluate(() => chrome.storage.local.set({ geminiKey: "AIza-lab", uiTheme: "dark", targets: ["fa"] }));
  const p = await ctx.newPage(); await p.setViewportSize({ width: 460, height: 700 });
  await p.goto(`chrome-extension://${id}/popup.html`); await p.waitForTimeout(1000);
  const view = () => p.evaluate(() => ({ tab: [...el("tabBar").children].find((b) => b.classList.contains("on"))?.dataset.tab, settings: document.body.classList.contains("settings-open"), heroShown: getComputedStyle(document.querySelector(".hero")).display !== "none", keysShown: !document.querySelector('.pane[data-pane="keys"]').hidden, styleShown: !document.querySelector('.pane[data-pane="style"]').hidden && getComputedStyle(document.querySelector('.pane[data-pane="style"]')).display !== "none", y: Math.round(document.scrollingElement.scrollTop) }));
  await p.click('#tabBar [data-tab="style"]'); await p.evaluate(() => window.scrollTo(0, 300)); await p.waitForTimeout(200);
  const before = await view();
  await p.evaluate(() => el("gearBtn").click()); await p.waitForTimeout(200);
  const s1 = await view();
  check("gear opens Settings alone (no Live card, no tab)", s1.settings && s1.keysShown && !s1.heroShown && !s1.styleShown, JSON.stringify(s1));
  await p.screenshot({ path: out + "/settings.png" });
  await p.evaluate(() => el("gearBtn").click()); await p.waitForTimeout(300);
  const s2 = await view();
  check("gear again: back on Style at the same scroll", !s2.settings && s2.tab === "style" && s2.styleShown && !s2.keysShown && Math.abs(s2.y - before.y) < 5, JSON.stringify(s2) + " was y " + before.y);
  await p.evaluate(() => el("gearBtn").click()); await p.waitForTimeout(200); await p.evaluate(() => el("settingsBack").click()); await p.waitForTimeout(300);
  const s3 = await view();
  check("Back: Style again", !s3.settings && s3.tab === "style" && Math.abs(s3.y - before.y) < 5, JSON.stringify(s3));
  await p.click('#tabBar [data-tab="translate"]'); await p.evaluate(() => el("gearBtn").click()); await p.waitForTimeout(200); await p.evaluate(() => el("settingsBack").click()); await p.waitForTimeout(200);
  check("from Subtitles, Back returns to Subtitles", (await view()).tab === "translate");
  await p.evaluate(() => el("gearBtn").click()); await p.waitForTimeout(200);
  await p.reload(); await p.waitForTimeout(1000);
  check("reopened while in Settings: still Settings", (await view()).settings);
} finally { await ctx.close(); fs.rmSync(prof, { recursive: true, force: true }); }
process.exit(bad ? 1 : 0);
