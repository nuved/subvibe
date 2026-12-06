// Smoke test on the real web: loads this folder as an extension in a fresh headless Chromium (playwright's,
// never your own browser or profile), asks the worker for KEY_STATUS, then opens a real YouTube video and
// checks the content script finds the player and draws its overlay, with no SubVibe errors.
//   node tools/smoke/real-site.mjs <node_modules with playwright or playwright-core> [video URL]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const [pwDir, url = "https://www.youtube.com/watch?v=dUAj5F1kb9E"] = process.argv.slice(2);
if (!pwDir) { console.error("usage: node tools/smoke/real-site.mjs <node_modules with playwright> [video URL]"); process.exit(2); }
const ext = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const req = createRequire(path.resolve(pwDir) + "/");
let chromium; try { ({ chromium } = req("playwright")); } catch { ({ chromium } = req("playwright-core")); }
const prof = fs.mkdtempSync(path.join(os.tmpdir(), "sv-smoke-"));
const ctx = await chromium.launchPersistentContext(prof, { channel: "chromium", headless: true, args: ["--disable-extensions-except=" + ext, "--load-extension=" + ext, "--autoplay-policy=no-user-gesture-required", "--lang=en-US"] });
let failed = 0;
const check = (name, ok, detail) => { if (!ok) failed++; console.log((ok ? "PASS " : "FAIL ") + name + (detail ? "  (" + detail + ")" : "")); };
try {
  let [sw] = ctx.serviceWorkers();
  if (!sw) sw = await ctx.waitForEvent("serviceworker", { timeout: 15000 });
  const id = new URL(sw.url()).host;
  const ep = await ctx.newPage();
  await ep.goto(`chrome-extension://${id}/popup.html`);
  const ask = () => ep.evaluate(() => chrome.runtime.sendMessage({ type: "KEY_STATUS" }));
  const none = await ask();
  check("KEY_STATUS with no keys: all no", none && none.gemini === false && none.openai === false && none.anthropic === false, JSON.stringify(none));
  await ep.evaluate(() => chrome.storage.local.set({ geminiKey: "lab-not-a-key", apiKey: "lab-not-a-key-either", anthropicKey: "  " }));
  const some = await ask();
  check("KEY_STATUS with keys: yes/no only, no key in the answer", some.gemini === true && some.openai === true && some.anthropic === false && !JSON.stringify(some).includes("lab-"), JSON.stringify(some));
  await ep.evaluate(() => chrome.storage.local.remove(["geminiKey", "apiKey", "anthropicKey"]));
  await ep.close();

  const page = await ctx.newPage();
  const logs = [];
  page.on("console", (m) => { const t = m.text(); if (/CopilotSubs|SubVibe/i.test(t)) logs.push(m.type() + ": " + t); });
  page.on("pageerror", (e) => logs.push("pageerror: " + e.message));
  await page.goto(url, { waitUntil: "domcontentloaded" });
  // EU consent wall: refuse everything and go on.
  if (/consent\./.test(page.url())) {
    const b = page.locator('button:has-text("Reject all"), button:has-text("Alle ablehnen")').first();
    await b.click({ timeout: 10000 }).catch(() => {});
    await page.waitForURL(/youtube\.com\/watch/, { timeout: 20000 }).catch(() => {});
  }
  check("reached the watch page", /youtube\.com\/watch/.test(page.url()), page.url());
  const overlay = await page.waitForSelector("#copilot-subs", { state: "attached", timeout: 30000 }).then(() => true, () => false);
  check("content script matched YouTube and drew its overlay", overlay);
  // The caption file is fetched (same origin, with the page's cookies) and its lines adopted.
  const t0 = Date.now();
  while (Date.now() - t0 < 25000 && !logs.some((l) => /cues|adopt/i.test(l) && !/spotted/.test(l))) await page.waitForTimeout(500);
  // Informational: a headless lab browser with no YouTube session gets the caption file back empty (200, no
  // body), before and after any change, so this cannot pass here; a real browser is the test for it.
  const got = logs.filter((l) => /fetching subtitle file|subtitle fetch failed|cues|adopt/i.test(l) && !/spotted/.test(l));
  console.log("INFO caption file: " + (got.map((l) => l.replace(/https:\S+/g, "<url>")).join(" | ").slice(0, 300) || "no fetch seen"));
  const errs = logs.filter((l) => /^(error|pageerror)/.test(l) && /CopilotSubs|SubVibe/.test(l));
  check("no SubVibe errors on the page", !errs.length, errs.slice(0, 3).join(" | "));
  console.log("log sample: " + logs.slice(0, 6).join(" || ").slice(0, 600));
} finally { await ctx.close(); fs.rmSync(prof, { recursive: true, force: true }); }
console.log(failed ? `FAIL ${failed}` : "PASS all");
process.exit(failed ? 1 : 0);
