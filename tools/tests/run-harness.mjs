// Runs a browser harness (tools/tests/*-harness/harness.html with a RUN button) in headless Chromium and prints its verdict.
//   node tools/tests/run-harness.mjs <folder that holds playwright-core> <path to harness.html>
// Exits 1 unless the page title starts with PASS. No network, no extension, no installed browser.
import { createRequire } from "node:module";
import path from "node:path";
const [pwDir, harness] = process.argv.slice(2);
if (!pwDir || !harness) { console.error("usage: node tools/tests/run-harness.mjs <node_modules with playwright-core> <harness.html>"); process.exit(2); }
const { chromium } = createRequire(path.resolve(pwDir) + "/")("playwright-core");
const browser = await chromium.launch({ headless: true, args: ["--autoplay-policy=no-user-gesture-required", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
const page = await browser.newPage();
const errs = [];
page.on("pageerror", (e) => errs.push(String(e)));
await page.goto("file://" + path.resolve(harness));
await page.click("#go");
await page.waitForFunction(() => /^(PASS|FAIL)/.test(document.title), null, { timeout: 90000 }).catch(() => {});
const title = await page.title();
console.log(title + "\n" + (await page.textContent("#out")));
if (errs.length) console.log("page errors:\n" + errs.join("\n"));
await browser.close();
process.exit(/^PASS/.test(title) && !errs.length ? 0 : 1);
