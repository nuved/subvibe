// Renders the two store promo tiles from promo-small.html (designed at 2x) and promo-marquee.html into the JPEGs the console takes.
//   node tools/store-screenshots/shoot-promos.mjs <node_modules with playwright>
import { createRequire } from "node:module"; import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url"; import { execFileSync } from "node:child_process";
const here = path.dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(path.resolve(process.argv[2] || "node_modules") + "/")("playwright");
const browser = await chromium.launch({ channel: "chromium" });
for (const [html, vw, vh, w, h, out] of [["promo-small.html", 880, 560, 440, 280, "promo-small-440x280.jpg"], ["promo-marquee.html", 1400, 560, 1400, 560, "promo-marquee-1400x560.jpg"]]) {
  const page = await browser.newPage({ viewport: { width: vw, height: vh } });
  await page.goto(pathToFileURL(path.join(here, html)).href); await page.evaluate(() => document.fonts.ready);
  const raw = path.join(here, "shots", html.replace(".html", "-raw.png"));
  await page.screenshot({ path: raw }); await page.close();
  execFileSync("sips", ["-s", "format", "jpeg", "-s", "formatOptions", "92", "-z", String(h), String(w), raw, "--out", path.join(here, out)], { stdio: "ignore" });
  console.log(out);
}
await browser.close();
