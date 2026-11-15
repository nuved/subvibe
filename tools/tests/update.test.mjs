import { test } from "node:test";
import assert from "node:assert/strict";
import "../../shared/update.js";

const U = globalThis.SV_UPDATE;

test("newer compares the three parts as numbers", () => {
  assert.ok(U.newer("v1330.6.0", "1330.5.0"));
  assert.ok(U.newer("1330.10", "1330.9.9"));
  assert.ok(U.newer("1331", "1330.99.99"));
  assert.ok(!U.newer("v1330.3.0", "1330.5.0"), "an older release (GitHub's latest lags the folder) says nothing");
  assert.ok(!U.newer("1330.5.0", "1330.5.0"));
  assert.ok(!U.newer("nightly", "1330.5.0"));
  assert.ok(!U.newer("v1330.6.0", ""));
});

test("fromRelease skips drafts, prereleases and old tags, and keeps the link on github.com", () => {
  assert.deepEqual(U.fromRelease({ tag_name: "v1330.6.0", html_url: "https://github.com/nuved/subvibe/releases/tag/v1330.6.0" }, "1330.5.0"),
    { version: "1330.6.0", url: "https://github.com/nuved/subvibe/releases/tag/v1330.6.0" });
  assert.equal(U.fromRelease({ tag_name: "v1330.6.0", draft: true }, "1330.5.0"), null);
  assert.equal(U.fromRelease({ tag_name: "v1330.6.0", prerelease: true }, "1330.5.0"), null);
  assert.equal(U.fromRelease({ tag_name: "v1330.3.0" }, "1330.5.0"), null);
  assert.equal(U.fromRelease({ tag_name: "v1330.6.0", html_url: "https://evil.example/x" }, "1330.5.0").url, "https://github.com/nuved/subvibe/releases/latest");
  assert.equal(U.fromRelease(null, "1330.5.0"), null);
});

test("only an unpacked install is told; at most once a day", () => {
  assert.equal(U.canSelfUpdate("development"), false);
  assert.equal(U.canSelfUpdate("normal"), true);
  const now = 10 * U.DAY;
  assert.ok(U.due(0, now));
  assert.ok(!U.due(now - 3600e3, now));
  assert.ok(U.due(now - U.DAY - 1, now));
  assert.ok(U.due(now + 5000, now), "a clock moved back doesn't silence it forever");
});

test("hostOutdated: a bridge without a version, or below HOST_MIN, is old", () => {
  assert.ok(U.hostOutdated(undefined));
  assert.ok(U.hostOutdated(String(U.HOST_MIN - 1)));
  assert.ok(!U.hostOutdated(String(U.HOST_MIN)));
  assert.ok(!U.hostOutdated(String(U.HOST_MIN + 1)));
});
