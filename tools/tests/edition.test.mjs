import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import "../../shared/edition.js";

const E = globalThis.SV_EDITION;
const read = (p) => fs.readFileSync(new URL("../../" + p, import.meta.url), "utf8");

test("the repo is the full edition: every feature is there", () => {
  assert.equal(E.name, "full");
  assert.equal(E.store, false);
  for (const f of [...E.extras, "subtitles", "live"]) assert.ok(E.has(f), f);
});

test("the store edition leaves out exactly the extras", () => {
  const S = E.make("store");
  assert.equal(S.name, "store");
  assert.ok(S.store);
  assert.deepEqual(S.extras, ["bridge", "board", "learn", "shot", "clip"]);
  for (const f of S.extras) assert.ok(!S.has(f), f + " is not in the store edition");
  for (const f of ["subtitles", "styles", "live", "film", "library"]) assert.ok(S.has(f), f + " stays");
  assert.equal(E.make("anything else").name, "full", "an unknown name is the full edition");
});

test("the one line build.sh --store rewrites is there once", () => {
  assert.equal(read("shared/edition.js").split('const NAME = "full";').length, 2);
});

test("every page and script that hides extras loads the edition first", () => {
  const m = JSON.parse(read("manifest.json"));
  const overlays = m.content_scripts.filter((c) => c.js.includes("content/common.js"));
  assert.ok(overlays.length >= 6);
  for (const c of overlays) assert.equal(c.js[0], "shared/edition.js", c.matches.join(" "));
  for (const page of ["popup.html", "library.html"]) {
    const html = read(page);
    const at = html.indexOf('<script src="shared/edition.js">');
    assert.ok(at > 0 && at < html.indexOf(page.replace(".html", ".js") + '"></script>'), page);
    assert.ok(html.includes("html.ed-store [data-extra] { display: none !important; }"), page + " hides [data-extra] in the store edition");
  }
  assert.ok(/importScripts\("shared\/edition\.js"/.test(read("background.js")), "the worker loads it first");
  assert.ok(read("build.sh").includes('"scripts": ["shared/edition.js"'), "and so does the Firefox event page");
});

test("every data-extra names a real extra, and each extra's entry points in the popup carry one", () => {
  const popup = read("popup.html"), lib = read("library.html");
  for (const m of (popup + lib).matchAll(/data-extra="([^"]*)"/g)) assert.ok(E.extras.includes(m[1]), m[1]);
  // the element that holds the needle, or the row / section that opens just above it
  const tagged = (html, needle, extra) => {
    const i = html.indexOf(needle); assert.ok(i > 0, needle);
    assert.ok(html.slice(Math.max(0, i - 160), i + needle.length + 60).includes('data-extra="' + extra + '"'), needle + " is tagged " + extra);
  };
  tagged(popup, 'data-tab="learn"', "learn");
  tagged(popup, 'data-pane="learn"', "learn");
  tagged(popup, 'id="cliBridgeSection"', "bridge");
  tagged(popup, 'id="shotRow"', "shot");
  tagged(popup, 'id="clipRow"', "clip");
  tagged(popup, 'id="storyBoard"', "board");
  tagged(popup, '<label for="tipsAhead">', "board");
  tagged(popup, 'id="communityTips"', "board");
  tagged(popup, 'id="tmdbKeyDot"', "board");
  tagged(lib, 'href="shots.html"', "shot");
  tagged(lib, 'id="skillsBox"', "clip");
});

test("tips ahead has no stored default: unset means ahead on the bridge, only when asked on a metered key", () => {
  const popup = read("popup.js"), common = read("content/common.js");
  assert.ok(popup.includes('tipsAhead: "", learnLang'));
  assert.ok(popup.includes('(state.translationProvider === "claude-cli" ? "1" : "off")'));
  assert.ok(common.includes('const tipsUnset = () => (settings.translationProvider === "claude-cli" ? "1" : "off");'));
  assert.ok(!/tipsAhead[^\n]{0,60}\|\| "1"/.test(common), "no path falls back to explaining ahead on its own");
});
