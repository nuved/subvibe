import { test } from "node:test";
import assert from "node:assert/strict";
import "../../shared/skillframes.js";
const F = globalThis.SV_SKILLFRAMES, N = F.W * F.H;
const board = (lines) => { const g = new Uint8Array(N).fill(30); for (const y of lines) for (let x = 4; x < 60; x++) g[y * F.W + x] = 220; return g; };
const noise = (g, k) => { const o = Uint8Array.from(g); for (let i = 0; i < N; i += 7) o[i] = Math.min(255, o[i] + ((i * k) % 13)); return o; };
const run = (frames) => { const push = F.detector(); return frames.map((g, i) => push(g, i * 500)).map((x, i) => x ? i * 500 : -1).filter((x) => x >= 0); };

test("a board is kept once it has held still for a second, not while it is changing", () => {
  // writing on the board: each sample adds a thick stroke (about 7% of the picture)
  const a = board([5]), b = board([5, 9, 10, 11, 14, 15, 16, 19, 20, 21]);
  const frames = [a, a, a, a, a, a, board([5, 9, 10, 11]), board([5, 9, 10, 11, 14, 15, 16]), b, b, b, b, b];
  assert.deepEqual(run(frames), [1500, 5500]); // a once it held 1 s (the first sample has nothing to compare); b once it held; nothing mid-writing
});

test("compression noise and a still picture keep nothing new", () => {
  const a = board([5, 20]);
  const frames = Array.from({ length: 40 }, (_, i) => noise(a, i));
  assert.equal(run(frames).length, 1);
});

test("going back to a picture already kept doesn't keep it again", () => {
  const a = board([5]), b = board([5, 15, 16, 17, 18]), m = board([0, 1, 2, 3, 30, 31, 32, 33]);
  const seg = (g, n) => Array(n).fill(g);
  const frames = [...seg(a, 8), m, ...seg(b, 8), m, ...seg(a, 8)];
  assert.equal(run(frames).length, 2);
});

test("black between scenes is never a board", () => {
  const black = new Uint8Array(N).fill(8);
  assert.equal(run(Array(20).fill(black)).length, 0);
});

test("grey() turns RGBA into one byte per pixel", () => {
  assert.deepEqual([...F.grey(new Uint8Array([255, 255, 255, 255, 0, 0, 0, 255]))], [255, 0]);
});
