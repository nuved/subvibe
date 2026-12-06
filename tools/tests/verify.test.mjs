import { test } from "node:test";
import assert from "node:assert/strict";
import { compare, readZip, crxToZip } from "../verify/verify.mjs";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const B = (s) => Buffer.from(s);
const ref = () => new Map([["manifest.json", B('{"version":"1.0","name":"x"}')], ["a.js", B("one")], ["b/c.js", B("two")]]);

test("the store's own manifest fields and signature folder are set aside; the rest must match", () => {
  const got = ref();
  got.set("manifest.json", B('{\n  "name": "x", "version": "1.0", "update_url": "https://clients2.google.com/service/update2/crx"\n}'));
  got.set("_metadata/verified_contents.json", B("[]"));
  const r = compare(got, ref());
  assert.equal(r.ok, true, r.lines.join("\n"));
  assert.equal(r.same, 3);
});

test("a changed, missing or extra file fails, and so does a manifest changed beyond the store's fields", () => {
  const changed = ref(); changed.set("a.js", B("one plus a tracker"));
  assert.equal(compare(changed, ref()).ok, false);
  const missing = ref(); missing.delete("b/c.js");
  assert.equal(compare(missing, ref()).ok, false);
  const extra = ref(); extra.set("evil.js", B("x"));
  assert.match(compare(extra, ref()).lines.join("\n"), /EXTRA\s+evil\.js/);
  const perms = ref(); perms.set("manifest.json", B('{"version":"1.0","name":"x","permissions":["<all_urls>"]}'));
  assert.equal(compare(perms, ref()).ok, false);
});

test("zips and crx files are read (stored and deflated entries)", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sv-verify-"));
  fs.writeFileSync(path.join(dir, "a.txt"), "hello ".repeat(200));
  fs.writeFileSync(path.join(dir, "b.txt"), "x");
  execFileSync("zip", ["-q", "-X", "-D", path.join(dir, "t.zip"), "a.txt", "b.txt"], { cwd: dir });
  const zip = fs.readFileSync(path.join(dir, "t.zip"));
  const files = readZip(zip);
  assert.equal(files.get("a.txt").toString(), "hello ".repeat(200));
  assert.equal(files.get("b.txt").toString(), "x");
  const hdr = Buffer.alloc(12 + 5); hdr.write("Cr24", 0, "latin1"); hdr.writeUInt32LE(3, 4); hdr.writeUInt32LE(5, 8);
  assert.equal(readZip(crxToZip(Buffer.concat([hdr, zip]))).get("b.txt").toString(), "x", "a crx3 header is skipped");
  fs.rmSync(dir, { recursive: true, force: true });
});
