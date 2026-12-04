// The two language lists (shared/langs.js): what can be read, and what Live can speak.
import { test } from "node:test";
import assert from "node:assert/strict";
import "../../shared/langs.js";

const SUB = globalThis.SV_LANGS, LIVE = globalThis.SV_LIVE_LANGS, ALIAS = globalThis.SV_LIVE_ALIAS;

test("no code is listed twice and every row is [code, name, flag]", () => {
  for (const list of [SUB, LIVE]) {
    assert.equal(new Set(list.map((l) => l[0])).size, list.length);
    for (const l of list) assert.ok(l.length === 3 && l[0] && l[1] && l[2], JSON.stringify(l));
  }
});

test("Live's list is Google's table of 78 (live-translate page, 2026-12-03)", () => {
  assert.equal(LIVE.length, 78);
});

test("every language Live speaks can be picked for subtitles, under its own or its plain code", () => {
  const sub = new Set(SUB.map((l) => l[0]));
  const toLive = (c) => (LIVE.some((l) => l[0] === c) ? c : ALIAS[c]);
  const reachable = new Set(SUB.map((l) => toLive(l[0])).filter(Boolean));
  // The two written forms of Chinese and Portuguese share one subtitle entry each.
  const missing = LIVE.map((l) => l[0]).filter((c) => !reachable.has(c) && !["zh-Hant", "pt-PT"].includes(c));
  assert.deepEqual(missing, []);
  assert.ok(sub.has("ca") && sub.has("uz"));
});
