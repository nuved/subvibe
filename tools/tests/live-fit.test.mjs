// Live's lines on the video: one row that fills from its start and turns when full (content/common.js, liveFitStep).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const src = fs.readFileSync(new URL("../../content/common.js", import.meta.url), "utf8");
const block = src.slice(src.indexOf("// LIVE-FIT-BEGIN"), src.indexOf("// LIVE-FIT-END"));
const ctx = {}; vm.createContext(ctx); vm.runInContext(block + "\nthis.liveFitStep = liveFitStep; this.liveTail = liveTail;", ctx);
const step = ctx.liveFitStep;
// A row that holds 20 characters.
const most = (words, from) => { let k = words.length - from; while (k > 1 && words.slice(from, from + k).join(" ").length > 20) k--; return k; };
const shown = (text, r) => text.split(" ").slice(r.from, r.to).join(" ");

test("a growing line keeps its first word until the row is full", () => {
  const st = { src: "", from: 0, n: 0 };
  let text = "";
  for (const w of ["one", "two", "three", "four"]) { text = text ? text + " " + w : w; const r = step(st, text, most); assert.equal(r.from, 0); assert.equal(shown(text, r), text); assert.equal(r.waiting, false); }
});

test("a full row turns: the next words start a new row, none is skipped", () => {
  const st = { src: "", from: 0, n: 0 };
  const seen = [];
  let text = "";
  for (const w of "alpha beta gamma delta epsilon zeta eta theta iota kappa".split(" ")) {
    text = text ? text + " " + w : w;
    const r = step(st, text, most);
    assert.ok(shown(text, r).length <= 20, "one row: " + shown(text, r));
    for (const x of shown(text, r).split(" ")) if (!seen.includes(x)) seen.push(x);
  }
  assert.deepEqual(seen, "alpha beta gamma delta epsilon zeta eta theta iota kappa".split(" "));
});

test("a burst that overfills the row fills it first and turns on the next update", () => {
  const st = { src: "", from: 0, n: 0 };
  step(st, "alpha beta", most);
  const text = "alpha beta gamma delta epsilon zeta";
  const a = step(st, text, most);
  assert.equal(shown(text, a), "alpha beta gamma"); assert.equal(a.waiting, true);
  const b = step(st, text, most); // the timer, or the next words
  assert.equal(shown(text, b), "delta epsilon zeta"); assert.equal(b.waiting, false);
});

test("a new page from the interpreter starts the row again", () => {
  const st = { src: "", from: 0, n: 0 };
  step(st, "alpha beta gamma delta epsilon", most); step(st, "alpha beta gamma delta epsilon", most);
  const r = step(st, "Next", most);
  assert.equal(r.from, 0); assert.equal(shown("Next", r), "Next");
});

test("one word longer than the row is still shown", () => {
  const st = { src: "", from: 0, n: 0 };
  const r = step(st, "Donaudampfschifffahrtsgesellschaft", most);
  assert.equal(r.to - r.from, 1);
});

test("a full row turns at a clause end in its second half; the words after it start the next row", () => {
  const most30 = (words, from) => { let k = words.length - from; while (k > 1 && words.slice(from, from + k).join(" ").length > 30) k--; return k; };
  const st = { src: "", from: 0, n: 0 };
  const text = "alles, was ich sehe, gefällt mir, kaufe ich";
  let r = step(st, text, most30);
  assert.equal(shown(text, r), "alles, was ich sehe, gefällt");
  r = step(st, text, most30);
  assert.equal(shown(text, r), "gefällt mir, kaufe ich", "not 'mir, kaufe ich': the phrase after the comma moves together");
  const st2 = { src: "", from: 0, n: 0 }, t2 = "Ja, und dann gehen wir nach Hause zurück heute";
  step(st2, t2, most30); r = step(st2, t2, most30);
  assert.equal(shown(t2, r).split(" ")[0], "Hause", "a comma in the first half is not used: the row turns where it was full");
});

test("paused: the spoken line shows its last sentences whole, from a sentence start", () => {
  const tail = ctx.liveTail;
  assert.equal(tail("Hm. Und weißt du?", 200), "Hm. Und weißt du?");
  const long = "Ich gehe rein und die Jagd beginnt. Alles, was ich sehe, kaufe ich. Hm. Und weißt du, was mir gerade einfällt?";
  assert.equal(tail(long, 70), "Alles, was ich sehe, kaufe ich. Hm. Und weißt du, was mir gerade einfällt?".length <= 70 ? "x" : "Hm. Und weißt du, was mir gerade einfällt?");
  const one = "und dann gehen wir alle zusammen nach Hause und kochen etwas Schönes für den Abend";
  const r = tail(one, 40);
  assert.ok(r.startsWith("… ") && r.length <= 42 && one.endsWith(r.slice(2)), r);
});
