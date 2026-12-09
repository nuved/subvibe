import { test } from "node:test";
import assert from "node:assert/strict";
import "../../shared/livevoice.js";

const L = globalThis.SV_LIVEVOICE;
const S = (wall, videoMs, o = {}) => ({ wall, videoMs, rate: 1, paused: false, base: "yt:/watch?v=a", ...o });

test("the clock predicts the video time between samples, and holds still when paused", () => {
  const h = [];
  L.ingest(h, S(1000, 5000));
  assert.equal(L.videoAt(h, 1500), 5500);
  L.ingest(h, S(2000, 6000, { paused: true }));
  assert.equal(L.videoAt(h, 9000), 6000, "paused: no movement");
  assert.equal(L.videoAt(h, 1500), 5500, "the past is read from the sample in effect then");
  assert.equal(L.videoAt(h, 500), null, "before any sample: unknown");
});

test("rate 1.5 moves the video 1.5 ms per wall ms", () => {
  const h = [];
  L.ingest(h, S(0, 10000, { rate: 1.5 }));
  assert.equal(L.videoAt(h, 1000), 11500);
});

test("a jump bigger than the prediction allows is a seek: a new epoch; so is a new video", () => {
  const h = [];
  const a = L.ingest(h, S(0, 10000));
  const b = L.ingest(h, S(1000, 11050));
  const c = L.ingest(h, S(2000, 40000));
  const d = L.ingest(h, S(3000, 41000, { base: "yt:/watch?v=b" }));
  assert.equal(a.epoch, b.epoch, "50 ms of drift is not a seek");
  assert.equal(c.epoch, b.epoch + 1);
  assert.equal(d.epoch, c.epoch + 1);
});

test("old clock samples are dropped but the one in effect 30 s back stays", () => {
  const h = [];
  for (let w = 0; w <= 60000; w += 1000) L.ingest(h, S(w, w), w);
  assert.ok(h.length < 40);
  assert.equal(L.videoAt(h, 30000), 30000);
});

test("utterances end at 400 ms of silence, trailing silence dropped", () => {
  const c = L.cutter();
  const v = (wall) => ({ voiced: true, ms: 100, wall }), q = (wall) => ({ voiced: false, ms: 100, wall });
  assert.equal(c.push(q(0)), null, "silence before any voice is not an utterance");
  c.push(v(100)); c.push(v(200)); c.push(q(300)); c.push(v(400)); // a short breath stays inside
  c.push(q(500)); c.push(q(600)); c.push(q(700));
  const u = c.push(q(800));
  assert.ok(u, "closed at the 4th silent piece");
  assert.equal(u.firstWall, 100);
  assert.equal(u.pieces.length, 4);
  assert.equal(u.ms, 400);
  assert.equal(c.open(), false);
});

test("continuous speech is cut at 15 s and the next piece is placed as its continuation", () => {
  const c = L.cutter();
  let u = null, w = 0;
  while (!u) { u = c.push({ voiced: true, ms: 500, wall: w }); w += 500; }
  assert.equal(u.cut, true);
  assert.equal(u.ms, 15000);
  const next = { firstWall: w, ms: 2000 };
  const p = L.place(next, { onsets: [], lagMs: 0, hist: [], prev: { cut: true, endWall: w, v: 20000, ms: u.ms } });
  assert.deepEqual(p, { v: 35000, how: "continued" });
});

test("an utterance lands on the video time of its speech onset", () => {
  const h = [];
  L.ingest(h, S(0, 60000));
  const onsets = [{ wall: 1000, v: L.videoAt(h, 1000) }];
  const p = L.place({ firstWall: 3800 }, { onsets, lagMs: 0, hist: h });
  assert.deepEqual(p, { v: 61000, how: "onset" });
  assert.equal(onsets[0].used, true);
});

test("a pause between the speech and its voice does not move the utterance (onset wins)", () => {
  const h = [];
  L.ingest(h, S(0, 60000));
  const onsets = [{ wall: 1000, v: L.videoAt(h, 1000) }];
  L.ingest(h, S(1500, 61500, { paused: true })); // paused right after the sentence began
  const p = L.place({ firstWall: 4000 }, { onsets, lagMs: 2800, hist: h });
  assert.equal(p.v, 61000);
});

test("without an onset, the lag places it, unless a seek or pause lies between", () => {
  const h = [];
  L.ingest(h, S(0, 60000));
  assert.deepEqual(L.place({ firstWall: 5000 }, { onsets: [], lagMs: 3000, hist: h }), { v: 62000, how: "lag", base: "yt:/watch?v=a" });
  L.ingest(h, S(5500, 90000)); // seek
  assert.equal(L.place({ firstWall: 7000 }, { onsets: [], lagMs: 3000, hist: h }), null);
  assert.equal(L.place({ firstWall: 7000 }, { onsets: [], lagMs: 0, hist: h }), null, "no lag known yet");
});

test("with a known lag the nearest onset is paired, and older ones are spent with it", () => {
  // Two sentences 1 s apart that the model merged into one answer, then a third sentence.
  const onsets = [{ wall: 1000, v: 1000 }, { wall: 2000, v: 2000 }, { wall: 5000, v: 5000 }];
  const a = L.pair(onsets, 4000, 3000); // lag 3 s → the 1000 onset
  assert.equal(a.v, 1000);
  const b = L.pair(onsets, 8100, 3000); // the 2000 onset is 6.1 s back, the 5000 one 3.1 s: nearest wins
  assert.equal(b.v, 5000);
  assert.equal(onsets[1].used, true, "the merged sentence's onset is not reused later");
});

test("onsets outside 0.3–8 s are not paired", () => {
  assert.equal(L.pair([{ wall: 1000, v: 1 }], 1100, 0), null);
  assert.equal(L.pair([{ wall: 1000, v: 1 }], 9500, 0), null);
});

test("heard ranges trail the clock by the lag plus a second, and close on a seek", () => {
  const h = [], st = { open: null, done: [] };
  L.ingest(h, S(0, 0, { rec: true }));
  L.growRange(st, h, 20000, 3000);
  assert.deepEqual(L.allRanges(st), [{ from: 0, to: 16000 }]);
  assert.equal(L.covered(L.allRanges(st), 10000), true);
  assert.equal(L.covered(L.allRanges(st), 15800), false, "the last half second hands over early");
  L.ingest(h, S(21000, 100000)); // seek far ahead, still recording
  L.growRange(st, h, 22000, 3000);
  L.growRange(st, h, 30000, 3000);
  const r = L.allRanges(st);
  assert.equal(r.length, 2);
  assert.equal(r[0].to, 18000, "the old range stops growing at the last voice in before the seek showed");
  assert.deepEqual(r[1], { from: 100000, to: 105000 });
});

test("no range grows while not recording (playing a covered part)", () => {
  const h = [], st = { open: null, done: [] };
  L.ingest(h, S(0, 0, { rec: false }));
  assert.equal(L.growRange(st, h, 20000, 3000), false);
  assert.deepEqual(L.allRanges(st), []);
});

test("ranges merge when they touch", () => {
  assert.deepEqual(L.mergeRanges([{ from: 5000, to: 9000 }, { from: 0, to: 5100 }, { from: 20000, to: 21000 }, { from: 3, to: 3 }]),
    [{ from: 0, to: 9000 }, { from: 20000, to: 21000 }]);
});

test("replay: what sounds now or starts within half a second, with the nudge", () => {
  const items = [{ v: 1000, ms: 2000 }, { v: 4000, ms: 1000 }, { v: 9000, ms: 500 }];
  assert.deepEqual(L.due(items, 3700, 0).map((d) => d.item.v), [4000], "the first one has ended at 3000");
  assert.deepEqual(L.due(items, 1500, 0)[0], { item: items[0], at: 1000, offsetMs: 500 }, "after a seek: start inside it");
  assert.deepEqual(L.due(items, 3700, -0.5).map((d) => d.at), [3500], "0.5 s earlier");
  assert.deepEqual(L.due(items, 2000, -0.5).map((d) => d.at), [500], "0.5 s earlier: the first is still sounding at 2.0 s");
  assert.deepEqual(L.due(items, 3700, 1).map((d) => d.at), [2000], "1 s later");
});

test("the nudge is clamped to ±3 s in 0.1 s steps", () => {
  assert.equal(L.clampShift(0.26), 0.3);
  assert.equal(L.clampShift(-9), -3);
  assert.equal(L.clampShift("x"), 0);
});

test("keys carry the video ms; a sentence heard again replaces the old copy", () => {
  const k = L.keyOf("yt:/watch?v=a", "fa", 61234.6);
  assert.equal(k, "yt:/watch?v=a:live:fa#61235");
  assert.equal(L.vOfKey(k), 61235);
  assert.equal(L.vOfKey("yt:/watch?v=a:live:fa:ranges"), null);
  const items = [{ v: 10000, ms: 2000 }, { v: 13000, ms: 1000 }, { v: 20000, ms: 1000 }];
  assert.deepEqual(L.replaced(items, 10800, 3000).map((i) => i.v), [10000, 13000]);
});

test("a kept line becomes timed cues: pages of the voice's words, spread over the line by length", () => {
  const text = "one two three four five six seven eight nine ten";
  const ps = L.pages(text, 20);
  assert.deepEqual(ps.map((p) => p.text), ["one two three four", "five six seven eight", "nine ten"]);
  const cues = L.cuesOf([{ v: 10000, end: 16000, text }], [], null, 20);
  assert.deepEqual(cues.map((c) => c.tr), ["one two three four", "five six seven eight", "nine ten"]);
  assert.equal(cues[0].startMs, 10000);
  assert.ok(cues[1].startMs > 12000 && cues[1].startMs < 13000, "the second page starts at its share of the words");
  assert.equal(cues[0].endMs, cues[1].startMs, "no gap, no overlap inside a line");
  assert.equal(cues[2].endMs, 17500, "the last page is held 1.5 s after the voice");
});

test("cue times follow the kept voice: a page never starts in the silence between two sentences", () => {
  const l = { v: 0, end: 10000, text: "aaaa bbbb cccc dddd" };
  // voice 0–2 s and 8–10 s, silence between: half the words are in the second sentence
  const cues = L.cuesOf([l], [{ v: 0, ms: 2000 }, { v: 8000, ms: 2000 }], null, 10);
  assert.deepEqual(cues.map((c) => c.tr), ["aaaa bbbb", "cccc dddd"]);
  assert.equal(cues[1].startMs, 8000);
});

test("the spoken words are cut at the same share, at a sentence end when one is near", () => {
  const cues = L.cuesOf([{ v: 0, end: 6000, text: "Das ist gut. Wir gehen jetzt nach Hause und essen etwas.", orig: "This is good. We go home now and eat something." }], [], null, 14);
  assert.equal(cues[0].text, "This is good.");
  assert.equal(cues.map((c) => c.text).join(" "), "This is good. We go home now and eat something.", "no spoken word lost or doubled");
  const old = L.cuesOf([{ v: 0, end: 4000, text: "a b" }], [], null, 90);
  assert.equal(old[0].text, "", "older lines have no spoken words");
});

test("cues: only heard lines, sorted, the next line cuts the hold short", () => {
  const lines = [{ v: 20000, end: 22000, text: "late" }, { v: 10000, end: 19500, text: "early" }, { v: 40000, end: 41000, text: "unheard" }];
  const cues = L.cuesOf(lines, [], [{ from: 9000, to: 30000 }], 90);
  assert.deepEqual(cues.map((c) => c.tr), ["early", "late"]);
  assert.equal(cues[0].endMs, 20000, "held until the next line, not over it");
  assert.deepEqual(L.cutAt("eins zwei", [0.3, 0.6, 0.9]).length, 4, "more cuts than words: empty pieces, nothing lost");
  assert.equal(L.cutAt("eins zwei", [0.3, 0.6, 0.9]).join(" ").trim().replace(/\s+/g, " "), "eins zwei");
});

test("a finished line spans the kept sentences spoken with it; a new copy replaces the old", () => {
  const placed = [{ firstWall: 1000, v: 50000, ms: 2000, base: "b" }, { firstWall: 3500, v: 52500, ms: 1500, base: "b" }, { firstWall: 9000, v: 58000, ms: 1000, base: "b" }];
  assert.deepEqual(L.spanOf(placed, { firstWall: 1800, lastWall: 4200 }), { v: 50000, end: 54000, base: "b" });
  assert.equal(L.spanOf(placed, { firstWall: 20000, lastWall: 21000 }), null);
  const lines = [{ v: 40000, end: 45000, text: "a" }, { v: 50500, end: 53000, text: "old" }];
  assert.deepEqual(L.mergeLines(lines, { v: 50000, end: 54000, text: "new" }).map((l) => l.text), ["a", "new"]);
});

test("a long turn is kept in pieces cut at a settled sentence end; the spoken words after as many sentences", () => {
  const out = "Das ist der erste Satz, der ziemlich lang ist und weitergeht. Hier kommt der zweite Satz mit mehr Worten darin. Und ein dritter Satz folgt jetzt noch dazu, damit es lang genug wird. Und noch ein paar Worte, die noch nicht fertig sind";
  const orig = "This is the first sentence, which is rather long and goes on. Here comes the second sentence with more words in it. And a third sentence follows now so that it gets long enough. And a few more words";
  const c = L.pieceCut(out, orig);
  assert.ok(c, "cut");
  assert.ok(out.slice(0, c.out).endsWith("lang genug wird."), out.slice(0, c.out));
  assert.ok(orig.slice(0, c.orig).endsWith("long enough."), orig.slice(0, c.orig));
  assert.equal(L.pieceCut("Kurz. Noch kurz.", "Short. Still short."), null, "short: not yet");
  assert.equal(L.pieceCut("a".repeat(150) + ". " + "b".repeat(30), ""), null, "the only sentence end is not settled 40 characters back");
  const run = Array.from({ length: 80 }, (_, i) => "wort" + i).join(" "); // no punctuation at all
  const r = L.pieceCut(run, "");
  assert.ok(r && run[r.out] === " " && r.out <= run.length - 40, "past 400 characters: at a word end");
});

test("pieces of one turn sit back to back: a sentence goes to one piece only", () => {
  const placed = [{ firstWall: 1000, v: 10000, ms: 2000, base: "b" }, { firstWall: 4000, v: 13000, ms: 2000, base: "b" }, { firstWall: 7000, v: 16000, ms: 2000, base: "b" }];
  const a = L.spanOf(placed, { firstWall: 900, lastWall: 4200 });
  const b = L.spanOf(placed, { firstWall: 4200, lastWall: 9000 });
  assert.deepEqual([a.v, a.end], [10000, 15000]);
  assert.deepEqual([b.v, b.end], [16000, 18000], "the second piece does not reach back into the first");
  const lines = L.mergeLines(L.mergeLines([], { ...a, text: "A" }), { ...b, text: "B" });
  assert.deepEqual(lines.map((l) => l.text), ["A", "B"], "so neither replaces the other");
});

test("a heard part with no kept voice near is not covered: Google speaks it again", () => {
  const ranges = [{ from: 0, to: 60000 }];
  assert.deepEqual(L.backed(ranges, []), [], "nothing kept: nothing covered");
  const b = L.backed(ranges, [{ v: 10000, ms: 2000 }, { v: 14000, ms: 2000 }, { v: 40000, ms: 1000 }]);
  assert.deepEqual(b, [{ from: 9700, to: 16000 }, { from: 39700, to: 41000 }], "a 2 s pause between two sentences is one stretch");
  assert.equal(L.covered(b, 12500), true);
  assert.equal(L.covered(b, 28000), false, "no sentence kept there");
  const hole = L.backed([{ from: 96000, to: 152000 }], [{ v: 118000, ms: 15000 }, { v: 138700, ms: 12300 }]);
  assert.equal(L.covered(hole, 125000), true);
  for (const t of [133000, 135600, 138000]) assert.equal(L.covered(hole, t), false, "15 s kept, 5.9 s of nothing, the next kept: all of the hole goes to Google");
  assert.equal(L.covered(hole, 139000), true);
  assert.deepEqual(L.backed([{ from: 11000, to: 12000 }], [{ v: 10000, ms: 2000 }]), [{ from: 11000, to: 12000 }], "never wider than what was heard");
});

test("a sentence that could not be kept takes its part out of the heard ranges", () => {
  const st = { open: { epoch: 0, base: "b", from: 30000, to: 50000 }, done: [{ from: 0, to: 20000 }] };
  assert.equal(L.punch(st, 5000, 8000), true);
  assert.deepEqual(st.done, [{ from: 0, to: 5000 }, { from: 8000, to: 20000 }]);
  assert.equal(L.punch(st, 45000, 52000), true, "the open range: what was heard before it stays, the rest starts after it");
  assert.deepEqual(L.allRanges(st), [{ from: 0, to: 5000 }, { from: 8000, to: 20000 }, { from: 30000, to: 45000 }]);
  assert.equal(st.open.from, 52000);
  assert.equal(L.punch(st, 21000, 29000), false, "nothing heard there");
});

test("a few words do not replace the kept sentence they are a piece of", () => {
  const items = [{ v: 148000, ms: 6300 }];
  assert.equal(L.fragmentOf(items, 149000, 1800), true);
  assert.equal(L.fragmentOf(items, 148200, 5900), false, "the same sentence heard again replaces it");
  assert.equal(L.fragmentOf(items, 160000, 1800), false);
});

test("a long stretch of voice is shared by the lines spoken over it, back to back", () => {
  // 15 s of voice from wall 10 000 at video 14 200, continued by 15 s more; the words come in pieces of about 6 s.
  const placed = [{ firstWall: 10000, v: 14200, ms: 15000, base: "b" }, { firstWall: 25000, v: 29200, ms: 15000, base: "b" }];
  const spans = [[11000, 16000], [16000, 22000], [22000, 28000], [28000, 41000]].map(([firstWall, lastWall]) => L.spanOf(placed, { firstWall, lastWall }));
  assert.deepEqual(spans.map((x) => [x.v, x.end]), [[14200, 20200], [20200, 26200], [26200, 32200], [32200, 44200]]);
  let lines = [];
  spans.forEach((x, i) => { lines = L.mergeLines(lines, { ...x, text: "p" + i }); });
  assert.deepEqual(lines.map((l) => l.text), ["p0", "p1", "p2", "p3"], "none replaces another");
  assert.equal(L.spanOf(placed, { firstWall: 41000, lastWall: 43000 }), null, "nothing left to take");
});

test("the cutter says since when its open utterance has been speaking", () => {
  const c = L.cutter();
  assert.equal(c.since(), 0);
  c.push({ voiced: true, ms: 100, wall: 5000 });
  assert.equal(c.since(), 5000);
  c.flush();
  assert.equal(c.since(), 0);
});
