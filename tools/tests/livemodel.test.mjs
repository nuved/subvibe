import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import "../../shared/livemodel.js";

const M = globalThis.SV_LIVEMODEL;

test("ids SubVibe stored before move up to Gemini 4 Live Translate", () => {
  assert.equal(M.CURRENT, "gemini-4-live-translate");
  for (const old of [undefined, "", "gemini-3.5-live-translate", "gemini-3.5-live-translate-preview", "models/gemini-3.5-live-translate-preview"])
    assert.equal(M.resolve(old), "gemini-4-live-translate", String(old));
});

test("an id set by hand is kept", () => {
  assert.equal(M.resolve("gemini-4-live"), "gemini-4-live");
  assert.equal(M.resolve(" gemini-5-live-translate "), "gemini-5-live-translate");
});

test("only the current model has a fallback, and it is the 3.5 preview", () => {
  assert.equal(M.fallbackOf("gemini-4-live-translate"), "gemini-3.5-live-translate-preview");
  assert.equal(M.fallbackOf("gemini-3.5-live-translate-preview"), "", "no loop back");
  assert.equal(M.fallbackOf("gemini-4-live"), "");
});

test("translate models are told apart from the turn-based ones", () => {
  assert.ok(M.isTranslate("gemini-4-live-translate"));
  assert.ok(M.isTranslate("gemini-3.5-live-translate-preview"));
  assert.ok(!M.isTranslate("gemini-4-live"));
});

test("the offscreen page loads the module before the Live code, and the popup's default is the current model", () => {
  const html = fs.readFileSync(new URL("../../offscreen.html", import.meta.url), "utf8");
  assert.ok(html.indexOf("shared/livemodel.js") > 0 && html.indexOf("shared/livemodel.js") < html.indexOf("offscreen-live.js"));
  const popup = fs.readFileSync(new URL("../../popup.js", import.meta.url), "utf8");
  assert.ok(popup.includes('liveModel: "' + M.CURRENT + '"'));
  assert.ok(!popup.includes("gemini-3.5-live-translate"), "no 3.5 id left in the popup");
});
