// The right-to-left character classes in the shipped code must catch Hebrew, Arabic and Persian and
// nothing else. content/common.js once held a precomposed letter that an editor split in two, so its
// class ran from U+05B4 to U+FDFF and called Chinese, Japanese, Korean, Hindi and Thai lines RTL
// (found by CodeQL, js/overly-large-range). Written with \u escapes now; this keeps it that way.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const FILES = ["content/common.js", "clip.js", "shot.js"];

test("every RTL class says yes to RTL scripts and no to the rest", () => {
  let n = 0;
  for (const f of FILES) {
    const src = fs.readFileSync(path.join(ROOT, f), "utf8");
    // character classes that start with the Hebrew block, written raw or escaped
    for (const m of src.matchAll(/\[(?:֐|\\u0590)[^\]]*\]/g)) {
      const re = new RegExp(m[0].replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16))));
      n++;
      for (const s of ["سلام", "שלום", "مرحبا"]) assert.ok(re.test(s), `${f} ${m[0]} misses ${s}`);
      for (const s of ["日本語", "中文", "한국어", "हिन्दी", "ไทย", "Привет", "Hello"]) assert.ok(!re.test(s), `${f} ${m[0]} calls ${s} RTL`);
    }
  }
  assert.ok(n >= 5, "found the classes (" + n + ")");
});
