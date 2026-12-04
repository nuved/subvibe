// The word highlight on Live's line: how many words stay lit when the interpreter sends more text, rewrites it or starts a new page.
// Runs the block cut out of content/common.js.   node --test tools/tests/live-sung.test.mjs
import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs"; import vm from "node:vm";
const src = fs.readFileSync(new URL("../../content/common.js", import.meta.url), "utf8");
const block = src.slice(src.indexOf("// LIVE-SUNG-BEGIN"), src.indexOf("// LIVE-SUNG-END"));
assert.ok(block.length > 200, "the block is where the test expects it");
const ctx = vm.createContext({}); vm.runInContext(block + "\nthis.step = liveSungStep; this.pace = liveSungPace;", ctx);
const { step, pace } = ctx;
const after = (to, prev, text) => { const sg = { to, total: prev ? prev.split(" ").length : 0 }; step(sg, prev, text); return [sg.to, sg.total]; };
test("more words on the same page keep what is lit and raise the total", () => assert.deepEqual(after(3, "one two three", "one two three four five"), [3, 5]));
test("a last word that only grew stays lit", () => assert.deepEqual(after(2, "hello wor", "hello world again"), [2, 3]));
test("a rewrite from the third word on puts out the words after it", () => assert.deepEqual(after(5, "a b c d e", "a b x y z"), [2, 5]));
test("a new page starts dark", () => assert.deepEqual(after(4, "the old page here", "something else"), [0, 2]));
test("the first text of a session lights nothing yet", () => assert.deepEqual(after(0, "", "first words"), [0, 2]));
test("the pace is speaking speed, and faster the further the voice is ahead", () => {
  assert.equal(pace(1), 300); assert.ok(pace(6) < pace(1)); assert.ok(pace(12) < pace(6)); assert.ok(pace(12) >= 100);
});
test("only Live's translated line asks for the highlight, and the setting switches it off", () => {
  assert.ok(src.includes('liveFitLine(rt, "__live", shown, settings.karaokeHl !== false)'));
  assert.ok(src.includes('liveFitLine(ro, "__orig", orig)'));
});
