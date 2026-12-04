// Builds both packages with the real build.sh into a temp folder and reads what is inside.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const out = fs.mkdtempSync(path.join(os.tmpdir(), "subvibe-build-"));
const build = (...flags) => {
  const log = execFileSync("bash", [path.join(ROOT, "build.sh"), ...flags], { env: { ...process.env, SUBVIBE_OUT_DIR: out }, encoding: "utf8" });
  return log.match(/Built (.+\.zip)/)[1];
};
const inside = (zip, file) => execFileSync("unzip", ["-p", zip, file], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
const names = (zip) => execFileSync("unzip", ["-Z1", zip], { encoding: "utf8" }).split("\n").filter(Boolean);
const source = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));

const storeZip = build("--store");
const fullZip = build();
const store = JSON.parse(inside(storeZip, "manifest.json"));
const full = JSON.parse(inside(fullZip, "manifest.json"));
test.after(() => fs.rmSync(out, { recursive: true, force: true }));

test("the two packages have names that can't be mixed up", () => {
  assert.match(path.basename(storeZip), /^subvibe-store-v\d+\.\d+\.\d+\.zip$/);
  assert.match(path.basename(fullZip), /^subvibe-v\d+\.\d+\.\d+\.zip$/);
});

test("store: asks for nothing beyond what the store version 1330.2 already had", () => {
  // The manifest of tag v1330.2.0, the version in the Chrome Web Store on 2026-12-03. Anything
  // more here is a new permission prompt (Chrome turns the extension off until it is accepted).
  assert.deepEqual(store.permissions, ["storage", "unlimitedStorage", "offscreen", "tabCapture"]);
  assert.deepEqual([...store.host_permissions].sort(), [
    "https://*.dw.com/*", "https://*.netflix.com/*", "https://*.udemy.com/*", "https://*.udemycdn.com/*", "https://*.youtube.com/*", "https://*.zdf.de/*",
    "https://api.anthropic.com/*", "https://api.openai.com/*", "https://generativelanguage.googleapis.com/*",
    "https://www.amazon.de/gp/video/*", "https://www.primevideo.com/*",
  ]);
  for (const k of ["optional_host_permissions", "optional_permissions", "externally_connectable", "commands"]) assert.equal(store[k], undefined, k);
});

test("store: runs only on sites it has permission for, and exposes only fonts and the marker", () => {
  const sites = store.content_scripts.flatMap((c) => c.matches);
  assert.ok(sites.length > 0);
  for (const s of sites) assert.ok(store.host_permissions.includes(s), s);
  assert.ok(!sites.some((s) => /\/\/(\*\.)?x\.com|twitter|linkedin/.test(s)), "no X, no LinkedIn Learning");
  assert.deepEqual(store.web_accessible_resources.map((w) => w.resources.join()), ["fonts/*", "marker.png"]);
  assert.ok(!JSON.stringify(store.web_accessible_resources).includes("<all_urls>"));
  for (const c of store.content_scripts.filter((c) => c.js.includes("content/common.js"))) assert.equal(c.js[0], "shared/edition.js");
});

test("store: the edition file says store, the bridge's installer is not in the zip, everything else is the source", () => {
  assert.ok(inside(storeZip, "shared/edition.js").includes('const NAME = "store";'));
  const files = names(storeZip);
  assert.ok(!files.some((f) => f.startsWith("bridge/")), "no bridge/ in the store zip");
  assert.ok(!files.some((f) => /^(tools|docs|build|service|subvibe-[^/]*)\//.test(f) || /\.md$/.test(f) || /(^|\/)\./.test(f)), "no dev files");
  for (const f of ["background.js", "popup.js", "popup.html", "content/common.js", "offscreen-live.js", "shared/livemodel.js"])
    assert.equal(inside(storeZip, f), fs.readFileSync(path.join(ROOT, f), "utf8"), f + " is byte-for-byte the source");
  assert.equal(store.version, source.version);
});

test("store: the setup guide and the popup name the six sites this package runs on", async () => {
  await import("../../shared/sites.js");
  assert.ok(names(storeZip).includes("shared/sites.js") && names(storeZip).includes("welcome.html"));
  assert.deepEqual(globalThis.SV_SITES.inPackage(store).map(([n]) => n), ["YouTube", "Netflix", "Prime Video", "ZDF", "DW", "Udemy"]);
});

test("full: the manifest and the edition file are the repo's own, and the bridge is in", () => {
  assert.deepEqual(full, source);
  assert.ok(inside(fullZip, "shared/edition.js").includes('const NAME = "full";'));
  assert.ok(full.permissions.includes("nativeMessaging"));
  assert.ok(names(fullZip).includes("bridge/install.sh"));
});

test("Firefox packages keep their edition and load the edition file in the event page", () => {
  const ff = JSON.parse(inside(build("--firefox"), "manifest.json"));
  assert.equal(ff.background.scripts[0], "shared/edition.js");
  assert.ok(ff.permissions.includes("nativeMessaging"));
  const sff = build("--store", "--firefox");
  assert.match(path.basename(sff), /^subvibe-store-firefox-v/);
  const sm = JSON.parse(inside(sff, "manifest.json"));
  assert.ok(!sm.permissions.includes("nativeMessaging") && sm.browser_specific_settings.gecko.id);
  assert.ok(inside(sff, "shared/edition.js").includes('const NAME = "store";'));
});
