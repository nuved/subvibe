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
    await __svLiveVoice.seed(base, "fa", 14000, 1.0, 550); await __svLiveVoice.seed(base, "fa", 16000, 1.0, 550); // the kept part goes on: 9.7-17 s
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
    await play(9800, 2000);              // through both sentences, inside the kept part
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
    // A pause of 5 s: Google goes on sending chunks, 1 s of voice (the end of what it heard) and then silence.
    // After play the voice may be at most that 1 s behind, not the length of the pause.
    { const pcm = (ms, amp) => { const i16 = new Int16Array(24 * ms); for (let i = 0; i < i16.length; i++) i16[i] = Math.sin(i / 8) * amp; let b = ""; const u = new Uint8Array(i16.buffer); for (let i = 0; i < u.length; i++) b += String.fromCharCode(u[i]); return btoa(b); };
      lvSeekMuteUntil = 0;
      kvClock({ base, live: false, vid: true, videoMs: vNow, rate: 1, paused: true, wall: wallNow(), shift: 0 }); await sleep(100);
      for (let i = 0; i < 50; i++) { scheduleLiveAudio(pcm(100, i < 10 ? 9000 : 0), "audio/pcm;rate=24000"); await sleep(100); }
      kvClock({ base, live: false, vid: true, videoMs: vNow, rate: 1, paused: false, wall: wallNow(), shift: 0 }); await sleep(100);
      out.e.backlogAfterPause = Math.round((lvCursor - lvCtxOut.currentTime) * 1000);
      await sleep(1200); for (let i = 0; i < 5; i++) { scheduleLiveAudio(pcm(100, 0), "audio/pcm;rate=24000"); await sleep(100); }
      out.e.backlogLater = Math.round((lvCursor - lvCtxOut.currentTime) * 1000); }
    // A long turn that never ends (a talk): voice in sentences, words growing, no turnComplete; then a jump back.
    // Its words must be kept (in pieces, and the rest at the jump) so the rewind has lines to show.
    kvClock({ base, live: false, vid: true, videoMs: 50000, rate: 1, paused: false, wall: wallNow(), shift: 0 });
    clock = { v0: 50000, w0: wallNow() };
    lvLagMs = 1000; lvSeekMuteUntil = 0; lvTurn = { orig: "", out: "" };
    const sentsOut = ["Erster Satz der langen Rede, der eine Weile dauert und einiges sagt.", "Der zweite Satz kommt gleich danach und hat auch genug Worte darin.", "Ein dritter Satz folgt, und die Rede geht immer weiter ohne Pause hier.", "Der vierte Satz ist noch nicht ganz fertig gesprochen worden, als"];
    const sentsOrig = ["First sentence of the long talk, which lasts a while and says a lot.", "The second sentence comes right after and has enough words too.", "A third sentence follows, and the talk goes on without a pause here.", "The fourth sentence has not been fully spoken yet when"];
    const kept0 = kv.lines.length;
    for (let t = 0; t < 1500; t += 250) { kvClock({ base, live: false, vid: true, videoMs: clock.v0 + (wallNow() - clock.w0), rate: 1, paused: false, wall: wallNow(), shift: 0 }); await sleep(250); } // the voice comes one lag after the speech
    for (let i = 0; i < sentsOut.length; i++) {
      for (let j = 0; j < 8; j++) { // 2 s of voice in 250 ms pieces, then 500 ms of silence
        kvClock({ base, live: false, vid: true, videoMs: clock.v0 + (wallNow() - clock.w0), rate: 1, paused: false, wall: wallNow(), shift: 0 });
        kvPiece(new Float32Array(6000).fill(0.2), 250, true);
        if (j === 4) { lvTurn.out = sentsOut.slice(0, i + 1).join(" "); lvTurn.orig = sentsOrig.slice(0, i + 1).join(" "); kvText(); }
        await sleep(250);
      }
      kvPiece(new Float32Array(12000), 500, false); await sleep(500);
    }
    const before = kv.lines.length + kv.pendLines.length;
    kvClock({ base, live: false, vid: true, videoMs: 50500, rate: 1, paused: false, wall: wallNow(), shift: 0 }); // jump back
    await sleep(200);
    out.f = { piecesBeforeJump: before - kept0, lines: kv.lines.slice(kept0).map((l) => ({ v: l.v, end: l.end, text: l.text, orig: l.orig })), turnLeft: lvTurn.out };
    // Continuous speech: 17 s of voice with no pause (kept as 15 s + the rest), its words arriving sentence by
    // sentence. Every piece of the words must become a kept line, back to back over the voice.
    clock = { v0: 120000, w0: wallNow() }; lvLagMs = 1000; lvSeekMuteUntil = 0; lvTurn = { orig: "", out: "" };
    const tk = () => kvClock({ base, live: false, vid: true, videoMs: clock.v0 + (wallNow() - clock.w0), rate: 1, paused: false, wall: wallNow(), shift: 0 });
    for (let i = 0; i < 6; i++) { tk(); await sleep(250); }
    const linesBefore = kv.lines.length;
    for (let i = 0; i < 68; i++) {
      tk(); kvPiece(new Float32Array(6000).fill(0.2), 250, true);
      if (i % 8 === 7) { const n = (i + 1) / 8; lvTurn.out += "Satz Nummer " + n + " der langen Rede geht hier weiter und sagt noch etwas dazu. "; lvTurn.orig += "Sentence number " + n + " of the long talk goes on here and says a bit more. "; kvText(); }
      await sleep(250);
    }
    kvPiece(new Float32Array(12000), 500, false); sendLiveText(true);
    for (let i = 0; i < 16; i++) { tk(); await sleep(250); }
    out.j = { lines: kv.lines.slice(linesBefore).filter((l) => l.v >= 119000 && l.v < 140000).map((l) => [l.v, l.end, l.text.length]), voice: kv.items.filter((it) => it.v >= 119000 && it.v < 140000).map((it) => [it.v, it.ms]) };
    // Music under the speech: the tab is never quiet, so no onset and no measured lag; no sentence can be placed
    // and none is kept. That part must not count as heard, or its replay is silence (nothing goes to Google there).
    const tickAt = (v0, w0) => kvClock({ base, live: false, vid: true, videoMs: v0 + (wallNow() - w0), rate: 1, paused: false, wall: wallNow(), shift: 0 });
    lvLagMs = 0; lvSeekMuteUntil = 0; kv.onsets = []; lvWs = { readyState: 1, send() {}, close() {} }; lvOpened = true;
    let w0 = wallNow(); const items0 = kv.items.length;
    for (let i = 0; i < 28; i++) { tickAt(80000, w0); kvPiece(i % 10 < 8 ? new Float32Array(6000).fill(0.2) : new Float32Array(6000), 250, i % 10 < 8); await sleep(250); }
    w0 = wallNow(); for (let i = 0; i < 6; i++) { tickAt(81000, w0); await sleep(250); } // back into it
    out.g = { kept: kv.items.length - items0, covered: kv.covered, heard: LV.allRanges(kv.ranges).filter((r) => r.to > 80000).map((r) => [Math.round(r.from), Math.round(r.to)]) };
    lvWs = null; lvOpened = false;
    // Two kept sentences that overlap on the video (3 s at 90 s, 3 s at 92 s): the second waits for the first.
    await __svLiveVoice.seed(base, "fa", 90000, 3.0, 440); await __svLiveVoice.seed(base, "fa", 92000, 3.0, 660);
    await __svLiveVoice.seedRange(base, "fa", 88000, 99000);
    kv.base = null; out.starts.splice(0);
    const ends = []; const stOrig = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (when, off) { ends.push({ from: when, to: when + this.buffer.duration - (off || 0) }); return stOrig.apply(this, arguments); };
    await play(89000, 7500);
    AudioBufferSourceNode.prototype.start = stOrig;
    out.i = { n: ends.length, gapMs: ends.length === 2 ? Math.round((ends[1].from - ends[0].to) * 1000) : null, starts: out.starts.splice(0) };
    // A hold with no clock to end it: the tab's own sound ends it within about a second, and a clock that goes on
    // saying "paused" does not bring it back.
    const pausedAt = { base, live: false, vid: true, videoMs: 81500, rate: 1, paused: true, wall: wallNow(), shift: 0 };
    kvClock(pausedAt); await sleep(150);
    out.h = { held: lvCtxOut.state };
    for (let i = 0; i < 12; i++) { lvTabSound(new Float32Array(1600).fill(0.2)); await sleep(100); }
    out.h.afterSound = lvCtxOut.state;
    kvClock({ ...pausedAt, wall: wallNow() }); await sleep(150); out.h.afterSameClock = lvCtxOut.state;
    kvClock({ ...pausedAt, paused: false, wall: wallNow() }); kvClock({ ...pausedAt, wall: wallNow() }); await sleep(150); out.h.afterRealPause = lvCtxOut.state;
    // Pauses while a kept sentence is about to start or is sounding, then on to a part that is not kept: Live's own
    // voice must be at full volume there. (It stayed at 0: the change set for the sentence's start outlived its stop.)
    { await __svLiveVoice.seed(base, "fa", 200000, 3.0, 440); await __svLiveVoice.seedRange(base, "fa", 198000, 204000);
      kv.base = null; let v0 = 199700, w0 = wallNow(), pausedNow = false;
      const ck = () => kvClock({ base, live: false, vid: true, videoMs: pausedNow ? v0 : v0 + (wallNow() - w0), rate: 1, paused: pausedNow, wall: wallNow(), shift: 0 });
      for (let i = 0; i < 4; i++) { ck(); await sleep(100); }
      for (let n = 0; n < 4; n++) { v0 = v0 + (wallNow() - w0); pausedNow = true; ck(); await sleep(120); pausedNow = false; w0 = wallNow(); ck(); await sleep(130); }
      const tone = () => { const i16 = new Int16Array(2400); for (let i = 0; i < i16.length; i++) i16[i] = Math.sin(i / 8) * 9000; let b = ""; const u = new Uint8Array(i16.buffer); for (let i = 0; i < u.length; i++) b += String.fromCharCode(u[i]); return btoa(b); };
      const say = async (ms) => { for (let t = 0; t < ms; t += 100) { ck(); scheduleLiveAudio(tone(), "audio/pcm;rate=24000"); await sleep(100); } }; // Live speaking: its volume can be read only while sound goes through it
      lvSeekMuteUntil = 0; v0 = 230000; w0 = wallNow(); ck(); await sleep(150); lvSeekMuteUntil = 0; await say(1500); // a part never heard
      out.m = { gain: +lvLiveGain.gain.value.toFixed(2), playing: kv.playing.size, covered: kv.covered };
      // and while a kept sentence sounds, Live's own voice is down
      v0 = 200200; w0 = wallNow(); ck(); await sleep(150); lvSeekMuteUntil = 0; await say(1200);
      out.m.gainUnderKept = +lvLiveGain.gain.value.toFixed(2); out.m.playingKept = kv.playing.size; }
    // A video that is loading looks live for a moment: the kept voice must not be switched off for it. A real
    // live stream switches it off after 2 s and the tab is told (covered: false); 3 s of "not live" brings it back.
    { const ck = (live) => kvClock({ base, live, vid: true, videoMs: 10200, rate: 1, paused: false, wall: wallNow(), shift: 0 });
      for (let i = 0; i < 4; i++) { ck(false); await sleep(250); } out.kept.splice(0);
      kv.keptSig = "the tab holds kept lines"; // as when the tab was last sent a kept part
      ck(true); await sleep(300); ck(false); await sleep(300);
      out.k = { offAfterBlip: kv.off };
      for (let i = 0; i < 10; i++) { ck(true); await sleep(250); }
      out.k.offWhenLive = kv.off; out.k.toldTab = out.kept.some((x) => x.covered === false);
      for (let i = 0; i < 15; i++) { ck(false); await sleep(250); }
      out.k.backOn = kv.off === false && kv.base === base; }
    kvEnd();
    await chrome.runtime.sendMessage({ type: "AUDIO_DELETE", prefix: base + ":live:" });
    return out;
  });
  const near = (a, b, tol) => Math.abs(a - b) <= tol;
  const sentsOrigAll = "First sentence of the long talk, which lasts a while and says a lot. The second sentence comes right after and has enough words too. A third sentence follows, and the talk goes on without a pause here. The fourth sentence has not been fully spoken yet when";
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
  const f = r.f, words = f.lines.map((l) => l.text).join(" ");
  check("a long turn is kept in pieces while it grows (no turn end needed)", f.piecesBeforeJump >= 1, JSON.stringify(f.piecesBeforeJump));
  check("a jump keeps the words so far: all four sentences are kept lines", /^Erster Satz/.test(words) && /als$/.test(words) && f.lines.length >= 2, JSON.stringify(f.lines.map((l) => [l.v, l.end, l.text.slice(0, 20) + "…" + l.text.slice(-12)])));
  check("the kept pieces sit back to back on the video, from about 50.5 s (voice at 51.5 s, lag 1 s)", f.lines.length && f.lines[0].v >= 50000 && f.lines[0].v <= 51000 && f.lines.every((l, i) => !i || l.v >= f.lines[i - 1].end - 1), JSON.stringify(f.lines.map((l) => [l.v, l.end])));
  check("the spoken words go with them", f.lines.map((l) => l.orig).join(" ") === sentsOrigAll, JSON.stringify(f.lines.map((l) => l.orig)));
  check("music under the speech: nothing kept, so the part is not covered on a replay", r.g.kept === 0 && r.g.covered === false, JSON.stringify(r.g));
  check("a hold ends when the tab makes sound for a second, and stays ended while the clock repeats itself", r.h.held === "suspended" && r.h.afterSound === "running" && r.h.afterSameClock === "running", JSON.stringify(r.h));
  check("the next real pause holds again", r.h.afterRealPause === "suspended", JSON.stringify(r.h));
  check("two kept sentences that overlap play one after the other, not at once", r.i.n === 2 && r.i.gapMs >= 0 && r.i.gapMs < 150, JSON.stringify(r.i));
  { const L2 = r.j.lines, gaps = L2.slice(1).map((l, i) => l[0] - L2[i][1]), from = L2.length ? L2[0][0] : 0, to = L2.length ? L2[L2.length - 1][1] : 0;
    check("continuous speech: every piece of the words is a kept line, back to back over the kept voice", L2.length >= 3 && gaps.every((g) => g >= 0 && g < 600) && to - from > 14000, JSON.stringify(r.j)); }
  check("a 5 s pause leaves the voice at most its own last second behind, and it catches up", r.e.backlogAfterPause > 500 && r.e.backlogAfterPause < 1300 && r.e.backlogLater < 250, "ms behind after play " + r.e.backlogAfterPause + ", 1.7 s later " + r.e.backlogLater);
  check("a moment of looking live does not switch the kept voice off; a live stream does, the tab is told, and it comes back", r.k.offAfterBlip === false && r.k.offWhenLive === true && r.k.toldTab === true && r.k.backOn === true, JSON.stringify(r.k));
  check("after pauses around a kept sentence, Live's own voice is at full volume where nothing is kept", r.m.gain > 0.9 && r.m.playing === 0 && r.m.covered === false, JSON.stringify(r.m));
  check("Live's own voice is down while a kept sentence sounds", r.m.playingKept >= 1 && r.m.gainUnderKept < 0.2, JSON.stringify(r.m));
  check("no page errors", !errs.length, errs.join(" | "));
} finally {
  await ctx.close();
  fs.rmSync(prof, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
