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

test("replay lines are paged from the start and shown at speaking pace", () => {
  const text = "one two three four five six seven eight nine ten";
  const ps = L.pages(text, 20);
  assert.deepEqual(ps.map((p) => p.text), ["one two three four", "five six seven eight", "nine ten"]);
  const lines = [{ v: 10000, end: 16000, text }];
  assert.equal(L.lineAt(lines, 9000, 0, 20), null, "before the line");
  assert.equal(L.lineAt(lines, 10100, 0, 20), "one two three four");
  assert.equal(L.lineAt(lines, 13500, 0, 20), "five six seven eight");
  assert.equal(L.lineAt(lines, 15900, 0, 20), "nine ten");
  assert.equal(L.lineAt(lines, 17000, 0, 20), "nine ten", "held 1.5 s after");
  assert.equal(L.lineAt(lines, 17600, 0, 20), null);
  assert.equal(L.lineAt(lines, 10100, 0.5, 20), null, "the nudge moves the words with the voice");
});

test("a finished line spans the kept sentences spoken with it; a new copy replaces the old", () => {
  const placed = [{ firstWall: 1000, v: 50000, ms: 2000, base: "b" }, { firstWall: 3500, v: 52500, ms: 1500, base: "b" }, { firstWall: 9000, v: 58000, ms: 1000, base: "b" }];
  assert.deepEqual(L.spanOf(placed, { firstWall: 1800, lastWall: 4200 }), { v: 50000, end: 54000, base: "b" });
  assert.equal(L.spanOf(placed, { firstWall: 20000, lastWall: 21000 }), null);
  const lines = [{ v: 40000, end: 45000, text: "a" }, { v: 50500, end: 53000, text: "old" }];
  assert.deepEqual(L.mergeLines(lines, { v: 50000, end: 54000, text: "new" }).map((l) => l.text), ["a", "new"]);
});

test("a kept line pages its spoken words too", () => {
  const lines = [{ v: 0, end: 4000, text: "a b", orig: "eins zwei drei vier" }];
  assert.equal(L.lineAt(lines, 100, 0, 90, "orig"), "eins zwei drei vier");
  assert.equal(L.lineAt([{ v: 0, end: 4000, text: "a b" }], 100, 0, 90, "orig"), null, "older lines have no spoken words");
});
