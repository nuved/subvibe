// Which part of a growing Live transcript is shown on the video (offscreen-live.js displayPage).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const src = fs.readFileSync(new URL("../../offscreen-live.js", import.meta.url), "utf8");
const a = src.indexOf("function displayPage"), b = src.indexOf("\n}", a) + 2;
const displayPage = vm.runInNewContext("(" + src.slice(a, b) + ")");

const TEXT = "do the speaking test with complete confidence. So, without further ado, let's get into it. Let's start off with one of the most popular speaking tips. I want you to watch each of these clips closely";

test("a short line is shown whole", () => {
  assert.equal(displayPage("  hello   there ", 90), "hello there");
  assert.equal(displayPage("", 90), "");
});

test("words already on screen never move: each step either adds to the end or starts a new page", () => {
  const words = TEXT.split(" ");
  let prev = "", flips = 0;
  for (let n = 1; n <= words.length; n++) {
    const now = displayPage(words.slice(0, n).join(" "), 90);
    assert.ok(now.length <= 90, now);
    if (now.startsWith(prev)) { prev = now; continue; } // grew at its end
    assert.equal(now, words[n - 1], "a new page starts with the new word alone"); flips++; prev = now;
  }
  assert.ok(flips >= 2 && flips <= 4, "pages for 200 characters: " + flips);
});

test("a page that is more than half full ends with its sentence", () => {
  assert.equal(displayPage("do the speaking test with complete confidence in every single part of it. So", 90), "So");
  assert.equal(displayPage("Yes. So", 90), "Yes. So");
});
