// Store screenshots from the real store-edition popup: captures three popup states and composes the 1280×800 PNGs (recipe: README.md).
//   node tools/store-screenshots/shoot.mjs <node_modules with playwright> <unzipped ./build.sh --store folder>
// Uses Playwright's own Chromium only, with a throwaway profile; makes no network call.
import { createRequire } from "node:module"; import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { fileURLToPath } from "node:url";
const [mods, ext] = process.argv.slice(2);
if (!mods || !ext) { console.error("usage: node shoot.mjs <node_modules with playwright> <unzipped store build>"); process.exit(2); }
const { chromium } = createRequire(path.resolve(mods) + "/")("playwright");
const here = path.dirname(fileURLToPath(import.meta.url)), shots = path.join(here, "shots");
// The popup is 460 CSS px wide. Drawn at 1.25× it is 575 px in the picture: the browser draws the letters at that
// size itself, and compose.html shows the capture pixel for pixel. (A shrunken 2× capture was soft; operator, 2026-12-04.)
const SCALE = 1.25, W = 460;
// tab → how much of the popup shows (CSS px from its top; ends on a clean edge, above the list of site names).
const CUT = { live: 530, subtitles: 592, style: 556 };
const prof = fs.mkdtempSync(path.join(os.tmpdir(), "sv-shoot-"));
const ctx = await chromium.launchPersistentContext(prof, { channel: "chromium", headless: true, args: ["--disable-extensions-except=" + path.resolve(ext), "--load-extension=" + path.resolve(ext)], viewport: { width: W, height: 620 }, deviceScaleFactor: SCALE });
const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent("serviceworker", { timeout: 15000 });
const ts = Date.now(), ok = (key, model) => ({ tail: key.slice(-4), ok: true, kind: "", message: "", model: model || "", models: null, ts });
await sw.evaluate((k) => chrome.storage.local.set(k), { targets: ["fa"], liveTarget: "fa", uiTheme: "light", uiTab: "translate", translationProvider: "claude", claudeModel: "claude-sonnet-5-5",
  apiKey: "sk-demo-0000", anthropicKey: "sk-ant-demo-0000", geminiKey: "AIza-demo-0000",
  keyChecks: { openai: ok("sk-demo-0000"), claude: ok("sk-ant-demo-0000", "claude-sonnet-5-5"), gemini: ok("AIza-demo-0000") } });
const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
const url = "chrome-extension://" + new URL(sw.url()).host + "/popup.html";
const snap = (tab) => p.screenshot({ path: path.join(shots, "raw-" + tab + ".png"), clip: { x: 0, y: 0, width: W, height: CUT[tab] } });
await p.goto(url); await p.waitForTimeout(1500);
await snap("subtitles");
await p.evaluate(() => { liveUI(true, "Speaking Persian. The voice runs 0.5 s behind."); }); await p.click("#liveSettingsFold > summary"); await p.waitForTimeout(800);
await snap("live");
await sw.evaluate(() => chrome.storage.local.set({ uiTheme: "dark" })); await p.reload(); await p.waitForTimeout(1500);
await p.evaluate(() => { selectTab("style"); }); await p.waitForTimeout(300); await p.click("#hlFold > summary"); await p.waitForTimeout(800); // Word highlight, not Look: two looks are named after video sites, and store images name none
await p.evaluate(() => { const t = document.querySelector("button.tab").parentElement; scrollTo(0, t.getBoundingClientRect().top + scrollY - 12); }); await p.waitForTimeout(300); // from the tabs down: the colours fit in the picture
await snap("style");
await ctx.close();
// Compose at 1280×800, scale 1: one picture pixel per capture pixel.
const b = await chromium.launch({ channel: "chromium", headless: true }), c = await (await b.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 })).newPage();
for (const tab of Object.keys(CUT)) {
  await c.goto("file://" + here + "/compose.html?tab=" + tab + "&w=" + Math.round(W * SCALE) + "&h=" + Math.round(CUT[tab] * SCALE)); await c.waitForTimeout(900);
  await c.screenshot({ path: path.join(shots, "composed-" + tab + ".png") });
  fs.copyFileSync(path.join(shots, "composed-" + tab + ".png"), path.join(here, "store-" + tab + "-1280x800.png"));
}
await b.close();
console.log("page errors:", errs.length ? errs.join("; ") : "none");
