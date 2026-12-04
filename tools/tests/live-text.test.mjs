// While Live speaks, whose words are the translated line on the video: the voice's (liveOwnsText) or the timed subtitles'.
// Runs the settings rule cut out of content/common.js.   node --test tools/tests/live-text.test.mjs
import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs"; import vm from "node:vm";
const src = fs.readFileSync(new URL("../../content/common.js", import.meta.url), "utf8");
const a = src.indexOf("const merged = { ...DEFAULTS, ...flat, ...ov };"), z = src.indexOf("return merged;", a);
assert.ok(a > 0 && z > a, "the settings rule is where the test expects it");
const rule = (flat, textKeySaved) => {
  const ctx = vm.createContext({ DEFAULTS: { enabled: true, translateOn: true, targets: ["en"], showOriginal: false, storyBoard: false }, flat, ov: {}, textKeySaved, svHas: () => false, out: null });
  vm.runInContext("var liveOwnsText = false; (function () { " + src.slice(a, z) + " out = { merged, liveOwnsText }; })();", ctx);
  return ctx.out;
};
test("Translate with a text key: the voice's words are the translated line, and the subtitles are still translated when Live is off", () => {
  const r = rule({ targets: ["fa"] }, true);
  assert.equal(r.liveOwnsText, true); assert.deepEqual([...r.merged.targets], ["fa"]); assert.ok(!r.merged.noTextKey);
});
test("Translate with only a Google key: as before, the voice's words stand in for the translation", () => {
  const r = rule({ targets: ["fa"] }, false);
  assert.equal(r.liveOwnsText, true); assert.equal(r.merged.noTextKey, true); assert.equal(r.merged.targets.length, 0);
});
test("Original only: the video's captions stay under the voice, with or without a text key", () => {
  assert.equal(rule({ targets: ["fa"], translateOn: false }, true).liveOwnsText, false);
  assert.equal(rule({ targets: ["fa"], translateOn: false }, false).liveOwnsText, false);
});
test("The Live setting switched off keeps the timed subtitles in Translate, but not when there is no text key to translate them", () => {
  assert.equal(rule({ targets: ["fa"], liveText: false }, true).liveOwnsText, false);
  assert.equal(rule({ targets: ["fa"], liveText: false }, false).liveOwnsText, true);
});
test("the popup has the switch and it is on unless switched off", () => {
  const html = fs.readFileSync(new URL("../../popup.html", import.meta.url), "utf8"), js = fs.readFileSync(new URL("../../popup.js", import.meta.url), "utf8");
  assert.ok(html.includes('id="liveText"')); assert.ok(js.includes('el("liveText").checked = state.liveText !== false;')); assert.ok(js.includes("persist({ liveText: el(\"liveText\").checked })"));
});
