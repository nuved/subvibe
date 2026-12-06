// Lab check for Live's kept voice (offscreen-live.js kv*, shared/livevoice.js), about 20 s: loads the extension in
// playwright's own Chromium (never the operator's browser), opens the capture page as a tab, puts two sentences
// through the real encode → store path, plays a fake video clock at them, and reads when each sentence was started
// against the video time. No Google call: connectLive is replaced by a counter.
// usage: node tools/live-voice/lab-check.mjs <node_modules with playwright> [extension folder]
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [pwDir, extArg] = process.argv.slice(2);
if (!pwDir) { console.error("usage: node tools/live-voice/lab-check.mjs <node_modules with playwright> [extension folder]"); process.exit(2); }
const ext = path.resolve(extArg || path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ".."));
const req = createRequire(path.resolve(pwDir) + "/");
let chromium; try { ({ chromium } = req("playwright")); } catch { ({ chromium } = req("playwright-core")); }

const prof = fs.mkdtempSync(path.join(os.tmpdir(), "sv-livevoice-"));
const ctx = await chromium.launchPersistentContext(prof, { channel: "chromium", headless: true, args: ["--disable-extensions-except=" + ext, "--load-extension=" + ext, "--autoplay-policy=no-user-gesture-required"] });
let failed = 0;
const check = (name, ok, detail) => { if (!ok) failed++; console.log((ok ? "PASS " : "FAIL ") + name + (detail ? "  (" + detail + ")" : "")); };
try {
  const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent("serviceworker", { timeout: 15000 });
  const page = await ctx.newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(String(e)));
  await page.goto("chrome-extension://" + new URL(sw.url()).host + "/offscreen.html");
  await page.waitForTimeout(500);
  const r = await page.evaluate(async () => {
    const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
    const base = "youtube:/watch?v=LABCHECK", out = { starts: [], connects: 0 };
    // eslint-disable-next-line no-global-assign
    connectLive = () => { out.connects++; };
    lvRunning = true; lvCfg = { targetCode: "fa", passVol: 0, tab: true };
    kvBegin();
    out.codec = await __svLiveVoice.seed(base, "fa", 10000, 1.0, 440);
    await __svLiveVoice.seed(base, "fa", 12000, 0.8, 660);
    await __svLiveVoice.seedRange(base, "fa", 0, 20000);
    const words = Array.from({ length: 30 }, (_, i) => "word" + i).join(" "); // three pages of about 90 characters
    await __svLiveVoice.seedLine(base, "fa", 10000, 12800, words, "Und weißt du, was mir gerade einfällt?");
    out.texts = []; out.kept = [];
    const send = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = (m, ...rest) => {
      if (m && m.type === "LIVE_TEXT") out.texts.push({ v: Math.round(clock.v0 + (wallNow() - clock.w0)), text: m.translated, orig: m.original });
      if (m && m.type === "LIVE_KEPT") out.kept.push({ v: clock ? Math.round(clock.v0 + (wallNow() - clock.w0)) : null, covered: m.covered, target: m.target, cues: m.cues });
      return send(m, ...rest);
    };
    const orig = AudioBufferSourceNode.prototype.start;
    let clock = null;
    AudioBufferSourceNode.prototype.start = function (when, off) {
      const w = wallNow() + Math.max(0, when - this.context.currentTime) * 1000; // the wall time it will sound
      out.starts.push({ dur: Math.round(this.buffer.duration * 1000), off: Math.round((off || 0) * 1000), v: Math.round(clock.v0 + (w - clock.w0) * 1) });
      return orig.apply(this, arguments);
    };
    // A video playing from v0 at rate 1; the tab's clock every 250 ms.
    async function play(v0, ms, shift) {
      clock = { v0, w0: wallNow() };
      for (let t = 0; t <= ms; t += 250) {
        kvClock({ base, live: false, videoMs: v0 + (wallNow() - clock.w0), rate: 1, paused: false, wall: wallNow(), shift: shift || 0 });
        await sleep(250);
      }
    }
    await play(8000, 5500);              // through both sentences
    out.a = { starts: out.starts.splice(0), connects: out.connects, covered: kv.covered, texts: out.texts.splice(0), kept: out.kept.splice(0) };
    await play(10600, 900);              // seek into the first sentence: it starts 600 ms in
    out.b = { starts: out.starts.splice(0), muteLeft: lvSeekMuteUntil - Date.now() };
    await play(9000, 2200, 0.5);         // the nudge: half a second later
    out.c = { starts: out.starts.splice(0) };
    await play(30000, 1000);             // a part never heard: Google again
    out.d = { connects: out.connects, covered: kv.covered, kept: out.kept.splice(0) };
    // The video pauses on a part never heard: the voice's output waits and the words arriving are held until play.
    ensureOut();
    const vNow = Math.round(clock.v0 + (wallNow() - clock.w0));
    kvClock({ base, live: false, vid: true, videoMs: vNow, rate: 1, paused: true, wall: wallNow(), shift: 0 });
    await sleep(150);
    lvSeekMuteUntil = 0; lvTurn = { orig: "Hallo", out: "سلام" };
    const n0 = out.texts.length; sendLiveText(true);
    out.e = { ctxPaused: lvCtxOut.state, sentWhilePaused: out.texts.length - n0 };
    kvClock({ base, live: false, vid: true, videoMs: vNow, rate: 1, paused: false, wall: wallNow(), shift: 0 });
    await sleep(200);
    out.e.ctxPlay = lvCtxOut.state; out.e.sentAfter = out.texts.slice(n0).map((t) => t.text);
    kvEnd();
    await chrome.runtime.sendMessage({ type: "AUDIO_DELETE", prefix: base + ":live:" });
    return out;
  });
  const near = (a, b, tol) => Math.abs(a - b) <= tol;
  check("encoded as Opus through WebCodecs", r.codec === "opus", r.codec);
  check("covered part: no connection to Google", r.a.connects === 0 && r.a.covered === true, "connects " + r.a.connects);
  check("sentence 1 starts on the picture at 10.0 s", r.a.starts[0] && near(r.a.starts[0].v, 10000, 60), JSON.stringify(r.a.starts[0]));
  check("sentence 2 starts on the picture at 12.0 s", r.a.starts[1] && near(r.a.starts[1].v, 12000, 60), JSON.stringify(r.a.starts[1]));
  check("decoded length matches (1.0 s, 0.8 s)", r.a.starts[0] && near(r.a.starts[0].dur, 1000, 40) && r.a.starts[1] && near(r.a.starts[1].dur, 800, 40));
  check("after a seek into it, sentence 1 resumes 600 ms in", r.b.starts[0] && near(r.b.starts[0].off, 600, 60), JSON.stringify(r.b.starts[0]));
  check("a seek drops the old spot's voice and words for about one lag", r.b.muteLeft > 0 && r.b.muteLeft < 3500, "ms left " + r.b.muteLeft);
  check("nudge +0.5 s starts sentence 1 at 10.5 s", r.c.starts[0] && near(r.c.starts[0].v, 10500, 60), JSON.stringify(r.c.starts[0]));
  check("leaving the kept part opens the connection again", r.d.connects >= 1 && r.d.covered === false, "connects " + r.d.connects);
  const k = r.a.kept, k0 = k[0] || { cues: [] }, cs = k0.cues;
  check("entering the kept part sends its lines once, as timed cues for the tab's subtitle engine", k.length === 1 && k0.covered === true && k0.target === "fa", JSON.stringify(k.map((x) => [x.v, x.covered, x.cues.length])));
  check("the kept line is cut into pages from 10.0 s, all its words kept", cs.length >= 3 && cs[0].tr.startsWith("word0 ") && cs[0].startMs === 10000 && cs.map((c) => c.tr).join(" ") === Array.from({ length: 30 }, (_, i) => "word" + i).join(" "), JSON.stringify(cs.map((c) => c.startMs + "-" + c.endMs + ":" + c.tr.split(" ")[0] + "…" + c.tr.split(" ").pop())));
  check("pages are timed on the kept voice: none starts in the silence 11.0–12.0 s", cs.every((c) => !(c.startMs > 11000 && c.startMs < 12000)), JSON.stringify(cs.map((c) => c.startMs)));
  check("the spoken line rides with the pages, nothing lost", cs.map((c) => c.text).filter(Boolean).join(" ") === "Und weißt du, was mir gerade einfällt?", JSON.stringify(cs.map((c) => c.text)));
  check("no line text is sent the old way while the kept voice plays", r.a.texts.length === 0, r.a.texts.length + " LIVE_TEXT");
  check("leaving the kept part tells the tab (covered: false)", r.d.kept.some((x) => x.covered === false), JSON.stringify(r.d.kept.map((x) => x.covered)));
  check("pause: the voice's output waits and no words reach the screen", r.e.ctxPaused === "suspended" && r.e.sentWhilePaused === 0, JSON.stringify(r.e));
  check("play: the voice goes on and the held words show", r.e.ctxPlay === "running" && r.e.sentAfter.join() === "سلام", JSON.stringify(r.e));
  check("no page errors", !errs.length, errs.join(" | "));
} finally {
  await ctx.close();
  fs.rmSync(prof, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
