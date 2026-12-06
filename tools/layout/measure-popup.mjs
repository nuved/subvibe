// Reads the exact position of every visible element in the popup and names what is out of line: near-miss edges, rows off centre, holes, cut text, things off screen.
//   node tools/layout/measure-popup.mjs <node_modules with playwright> [extension folder, default: this repo] [--json out.json] [--shots folder]
// Loads the extension in Playwright's own Chromium (never an installed browser), walks three states of the popup
// (Subtitles tab idle, Live running with its fold open, Style tab with every fold open) and prints one line per finding
// with the pixels. --json writes every element's box (x, y, width, height) per state; --shots saves a picture of each.
// It needs no key and no network; one run is about ten seconds. Exit code 0 always: the findings are for reading.
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const flag = (n) => { const i = args.indexOf(n); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v; };
const jsonOut = flag("--json"), shots = flag("--shots");
const [pwDir, extArg] = args;
if (!pwDir) { console.error("usage: node tools/layout/measure-popup.mjs <node_modules with playwright> [extension folder] [--json out.json] [--shots folder]"); process.exit(2); }
const ext = path.resolve(extArg || path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ".."));
const req = createRequire(path.resolve(pwDir) + "/");
let chromium; try { ({ chromium } = req("playwright")); } catch { ({ chromium } = req("playwright-core")); }

// Runs inside the popup page. Returns { boxes, findings } for what is on screen now.
function measure() {
  const W = document.documentElement.clientWidth;
  const r1 = (n) => Math.round(n * 10) / 10;
  const box = (e) => { const r = e.getBoundingClientRect(); return { x: r1(r.left), y: r1(r.top + scrollY), w: r1(r.width), h: r1(r.height), r: r1(r.right), b: r1(r.bottom + scrollY) }; };
  const shown = (e) => {
    if (!e.getClientRects().length) return false;
    const r = e.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false;
    for (let n = e; n && n.nodeType === 1; n = n.parentElement) { const cs = getComputedStyle(n); if (cs.visibility === "hidden" || cs.display === "none" || +cs.opacity < 0.05) return false; }
    return true;
  };
  const label = (e) => {
    const cls = typeof e.className === "string" && e.className.trim() ? "." + e.className.trim().split(/\s+/).slice(0, 2).join(".") : "";
    const own = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(" ").trim() || (e.children.length < 3 ? (e.textContent || "").trim() : "");
    return (e.id ? "#" + e.id : e.tagName.toLowerCase() + cls) + (own ? ' "' + own.slice(0, 28) + '"' : "");
  };
  const scrolls = (e) => { for (let n = e.parentElement; n; n = n.parentElement) { const cs = getComputedStyle(n); if (/(auto|scroll)/.test(cs.overflowX) && n.scrollWidth > n.clientWidth + 1) return true; } return false; };
  const all = [...document.body.querySelectorAll("*")].filter((e) => !/^(SCRIPT|STYLE|OPTION|PATH|CIRCLE|SVG|BR)$/i.test(e.tagName) && shown(e));
  const boxes = all.filter((e) => e.id || /^(BUTTON|SELECT|INPUT|SUMMARY|LABEL|SECTION|DETAILS|NAV|P|H1|H2|H3)$/.test(e.tagName) || /\b(row|lbl|hint|info|chips|seg2|segopt)\b/.test(String(e.className)))
    .map((e) => ({ el: label(e), ...box(e) }));
  const f = [];
  const say = (kind, text) => f.push(kind + ": " + text);
  const CONTROL = "select, input:not([type=checkbox]):not([type=color]):not([type=range]), .seg2, .segmodes, button.livebtn, details.customize > summary, .chips, .syncrow, .prevwrap";

  // 1. off screen, and text that is cut
  for (const e of all) {
    const b = box(e);
    if ((b.r > W + 0.5 || b.x < -0.5) && !scrolls(e)) say("off-screen", label(e) + " spans x " + b.x + " to " + b.r + ", the popup is " + W + " wide");
    const cs = getComputedStyle(e);
    if (e.children.length === 0 && (e.textContent || "").trim() && /hidden|clip/.test(cs.overflowX) && e.scrollWidth > e.clientWidth + 1 && !/^(INPUT|SELECT)$/.test(e.tagName))
      say("cut-text", label(e) + " shows " + e.clientWidth + " px of " + e.scrollWidth);
  }
  // 2. a row whose pieces do not sit on one centre line
  for (const row of all.filter((e) => /^(flex|inline-flex)$/.test(getComputedStyle(e).display) && !/column/.test(getComputedStyle(e).flexDirection) && getComputedStyle(e).flexWrap === "nowrap")) {
    const kids = [...row.children].filter(shown).filter((k) => getComputedStyle(k).position !== "absolute");
    if (kids.length < 2 || getComputedStyle(row).alignItems !== "center") continue; // only rows that mean to be centred
    const cy = kids.map((k) => { const b = box(k); return b.y + b.h / 2; });
    const spread = Math.max(...cy) - Math.min(...cy);
    if (spread > 2) say("row-centre", label(row) + ": centres spread " + r1(spread) + " px (" + kids.map((k, i) => label(k).slice(0, 22) + " " + r1(cy[i])).join(", ") + ")");
  }
  // 3. edges that almost line up: the same kind of control starting or ending a few pixels apart inside one block
  const blocks = all.filter((e) => /^(SECTION|DETAILS)$/.test(e.tagName) || /\b(card|pane)\b/.test(String(e.className)));
  const seen = new Set();
  for (const blk of blocks) {
    const ctl = [...blk.querySelectorAll(CONTROL)].filter(shown).filter((c) => !scrolls(c));
    for (const side of ["x", "r"]) {
      const vals = [...new Set(ctl.map((c) => box(c)[side]))].sort((a, b) => a - b);
      for (let i = 1; i < vals.length; i++) {
        const d = vals[i] - vals[i - 1];
        if (d < 0.6 || d > 40) continue;
        const a = ctl.filter((c) => box(c)[side] === vals[i - 1]), b2 = ctl.filter((c) => box(c)[side] === vals[i]);
        const key = side + vals[i - 1] + ":" + vals[i] + label(a[0]) + label(b2[0]);
        if (seen.has(key)) continue; seen.add(key);
        say(side === "x" ? "left-edges" : "right-edges", label(a[0]) + " at " + vals[i - 1] + " vs " + label(b2[0]) + " at " + vals[i] + " (" + r1(d) + " px apart)");
      }
    }
  }
  // 4. holes and overlaps between the things stacked in a block
  for (const blk of blocks) {
    const kids = [...blk.children].filter(shown).filter((k) => !/absolute|fixed/.test(getComputedStyle(k).position));
    for (let i = 1; i < kids.length; i++) {
      const a = box(kids[i - 1]), b = box(kids[i]);
      if (b.y < a.y + 2) continue; // side by side
      const gap = r1(b.y - a.b);
      if (gap > 26) say("hole", gap + " px between " + label(kids[i - 1]) + " and " + label(kids[i]));
      if (gap < -1.5) say("overlap", label(kids[i]) + " starts " + (-gap) + " px inside " + label(kids[i - 1]));
    }
  }
  // 4b. empty bands: a stretch of the page with nothing in it (padding of one block on top of the margin of the next, an empty line that keeps its height)
  const ink = all.filter((e) => /^(BUTTON|SELECT|INPUT|SUMMARY|IMG)$/.test(e.tagName) || [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
    .map((e) => ({ e, ...box(e) })).sort((a, b) => a.y - b.y);
  let floor = ink.length ? ink[0].b : 0, last = ink[0];
  for (const k of ink) {
    if (k.y - floor > 30) say("empty-band", r1(k.y - floor) + " px of nothing between " + label(last.e) + " (ends " + floor + ") and " + label(k.e) + " (starts " + k.y + ")");
    if (k.b > floor) { floor = k.b; last = k; }
  }
  // 5. things to press that are small
  for (const e of all.filter((e) => /^(BUTTON|SELECT|SUMMARY|A)$/.test(e.tagName) || e.classList.contains("info") || (e.tagName === "INPUT" && e.type !== "hidden"))) {
    const b = box(e); if (e.tagName === "INPUT" && e.type === "checkbox") continue;
    if (b.h < 22 || b.w < 22) say("small-target", label(e) + " is " + b.w + " × " + b.h);
  }
  // 6. heights of like controls in one block
  for (const blk of blocks.filter((b) => b.tagName === "DETAILS" || /\bcard\b/.test(String(b.className)))) {
    const hs = [...blk.querySelectorAll("select, input[type=text], input[type=number]")].filter(shown).map((c) => [box(c).h, label(c)]);
    const uniq = [...new Set(hs.map((h) => h[0]))];
    if (uniq.length > 1 && Math.max(...uniq) - Math.min(...uniq) <= 10) say("heights", "in " + label(blk) + ": " + hs.map((h) => h[1].slice(0, 20) + " " + h[0]).join(", "));
  }
  return { width: W, boxes, findings: [...new Set(f)] };
}

const STATES = [
  ["subtitles tab, idle", () => { selectTab("translate"); }],
  ["live running, folds open", () => {
    liveIsMine = true;
    liveNoteShow('You are interpreting the sound of a video into Persian for one listener who is watching it. The video is titled "LIVE: Breaking News".');
    liveUI(true, "Playing the kept Persian voice on the picture. Nothing is sent to Google.");
    if (typeof liveKeptUI === "function") liveKeptUI({ on: true, keptSecs: 372, shift: 0, connected: false }); // the kept voice's − / + row
    document.querySelectorAll('[data-pane="translate"] details').forEach((d) => { d.removeAttribute("name"); d.open = true; });
    const live = document.getElementById("liveSettingsFold"), kept = live.cloneNode(true); kept.open = true; live.replaceWith(kept); // a copy has no listeners: it stays open beside the others // name="…" makes them an accordion: one at a time
  }],
  ["style tab, folds open", () => { liveUI(false, ""); selectTab("style"); document.querySelectorAll('[data-pane="style"] details').forEach((d) => { d.removeAttribute("name"); d.open = true; }); }],
];

const prof = fs.mkdtempSync(path.join(os.tmpdir(), "sv-layout-"));
const ctx = await chromium.launchPersistentContext(prof, { channel: "chromium", headless: true, args: ["--disable-extensions-except=" + ext, "--load-extension=" + ext], viewport: { width: 460, height: 900 } });
const out = {};
try {
  const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent("serviceworker", { timeout: 15000 });
  await sw.evaluate(() => chrome.storage.local.set({ targets: ["fa"], liveTarget: "fa", geminiKey: "x-test" }));
  const page = await ctx.newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(String(e)));
  await page.goto("chrome-extension://" + new URL(sw.url()).host + "/popup.html");
  await page.waitForTimeout(1500);
  if (shots) fs.mkdirSync(shots, { recursive: true });
  for (const [name, prep] of STATES) {
    await page.evaluate(prep); await page.waitForTimeout(700); // folds take 0.42 s to open
    const m = await page.evaluate(measure);
    out[name] = m;
    console.log("\n== " + name + " (popup " + m.width + " px wide, " + m.boxes.length + " elements, " + m.findings.length + " findings)");
    for (const line of m.findings) console.log("  " + line);
    if (shots) await page.screenshot({ path: path.join(shots, name.replace(/[^a-z]+/g, "-") + ".png"), fullPage: true });
  }
  if (errs.length) console.log("\npage errors: " + errs.join("; "));
  if (jsonOut) { fs.writeFileSync(jsonOut, JSON.stringify(out, null, 1)); console.log("\nboxes written to " + jsonOut); }
} finally { await ctx.close(); fs.rmSync(prof, { recursive: true, force: true }); }
