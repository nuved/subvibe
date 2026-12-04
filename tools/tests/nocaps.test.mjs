// shared/nocaps.js: what the overlay says on a video that gives it no captions. The browser side
// (calm colour, once per video, at once when the site lists no track) is tools/tests/nocaps-harness.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import "../../shared/nocaps.js";

const N = globalThis.SV_NOCAPS;

test("captions that exist but are off are told apart from none and from not known", () => {
  assert.equal(N.state({ tracks: 3 }), "off");
  assert.equal(N.state({ tracks: null, textTracks: 1 }), "off");
  assert.equal(N.state({ tracks: null, ccButton: true }), "off");
  assert.equal(N.state({ tracks: 0, ccButton: true }), "off", "a CC button outweighs an empty list");
  assert.equal(N.state({ tracks: 0 }), "none");
  assert.equal(N.state({ tracks: null }), "unknown");
  assert.equal(N.state(), "unknown");
});

test("each state has its own short sentence; none blames the user or shouts", () => {
  const lines = ["off", "none", "unknown"].map((s) => N.line(s));
  assert.equal(new Set(lines).size, 3);
  for (const l of lines) { assert.ok(l.length <= 90, l); assert.doesNotMatch(l, /[A-Z]{3,}|!|failed|error/); }
  assert.match(N.line("off"), /Turn on CC/);
  assert.equal(N.line("none"), "This video has no captions.");
  assert.match(N.line("unknown"), /If the player has a CC button/);
});

test("Live Translate is offered only with a Google key, and never when captions are just off", () => {
  assert.match(N.line("none", { live: true }), /Live Translate/);
  assert.match(N.line("unknown", { live: true }), /Live Translate/);
  assert.doesNotMatch(N.line("none", { live: false }), /Live/);
  assert.doesNotMatch(N.line("off", { live: true }), /Live/);
});

test("a player's caption control is recognised by its label, other controls aren't", () => {
  for (const yes of ["Subtitles", "Closed captions (c)", "Untertitel", "Sous-titres", "Subtítulos", "字幕"]) assert.ok(N.namesCaptions(yes), yes);
  for (const no of ["Play", "Settings", "Full screen", "Mute", "", null]) assert.ok(!N.namesCaptions(no), String(no));
});

test("every page that runs the overlay loads this file first, in both editions", () => {
  const m = JSON.parse(fs.readFileSync(new URL("../../manifest.json", import.meta.url), "utf8"));
  const lists = m.content_scripts.filter((c) => c.js.includes("content/common.js"));
  assert.ok(lists.length >= 6);
  for (const c of lists) assert.ok(c.js.indexOf("shared/nocaps.js") >= 0 && c.js.indexOf("shared/nocaps.js") < c.js.indexOf("content/common.js"), c.matches.join());
});
