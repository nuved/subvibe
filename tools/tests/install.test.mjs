// bridge/install.sh in a throwaway HOME: piped through bash (as the popup's curl line runs it)
// it installs the downloaded host, never a file of that name in the current folder; Firefox's
// manifest only with --firefox; --remove takes it all back. Also the background's filter on
// subtitle URLs a page hands over (FETCH_SUBS).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ID = "abcdefghijklmnopabcdefghijklmnop";
const mac = process.platform === "darwin";

function sandbox() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "sv-inst-"));
  const chrome = mac ? path.join(home, "Library/Application Support/Google/Chrome") : path.join(home, ".config/google-chrome");
  const ff = mac ? path.join(home, "Library/Application Support/Mozilla") : path.join(home, ".mozilla");
  const ffHosts = path.join(ff, mac ? "NativeMessagingHosts" : "native-messaging-hosts");
  fs.mkdirSync(chrome, { recursive: true }); fs.mkdirSync(ff, { recursive: true });
  const bin = path.join(home, "bin"); fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, "claude"), "#!/bin/sh\necho '9.9.9 (Claude Code)'\n", { mode: 0o755 });
  // A "raw.githubusercontent.com" on disk: <raw>/<ref>/bridge/subvibe-claude-host.pl
  const raw = path.join(home, "raw"); fs.mkdirSync(path.join(raw, "main/bridge"), { recursive: true });
  fs.copyFileSync(path.join(ROOT, "bridge/subvibe-claude-host.pl"), path.join(raw, "main/bridge/subvibe-claude-host.pl"));
  // The trap: a folder holding a file named like the bridge, where the user runs the curl line.
  const cwd = path.join(home, "Downloads"); fs.mkdirSync(cwd);
  fs.writeFileSync(path.join(cwd, "subvibe-claude-host.pl"), "#!/usr/bin/perl\n# __CLAUDE_BIN__ DECOY\nprint 1;\n");
  return { home, chrome, ffHosts, bin, raw, cwd };
}

function piped(sb, args) {
  return spawnSync("bash", ["-s", "--", ...args], {
    cwd: sb.cwd, input: fs.readFileSync(path.join(ROOT, "bridge/install.sh")), encoding: "utf8",
    env: { PATH: sb.bin + ":/usr/bin:/bin", HOME: sb.home, SUBVIBE_RAW: "file://" + sb.raw },
  });
}

test("curl | bash installs the downloaded host, not a same-named file in the current folder", () => {
  const sb = sandbox();
  const r = piped(sb, [ID]);
  assert.equal(r.status, 0, r.stderr);
  const host = fs.readFileSync(path.join(sb.home, ".subvibe/subvibe-claude-host.pl"), "utf8");
  assert.doesNotMatch(host, /DECOY/);
  assert.match(host, /sub ping|"ping"/);
  assert.match(host, new RegExp(sb.bin.replace(/[/.]/g, "\\$&") + "/claude"), "the claude path is baked in");
  const m = JSON.parse(fs.readFileSync(path.join(sb.chrome, "NativeMessagingHosts/com.subvibe.claude.json"), "utf8"));
  assert.deepEqual(m.allowed_origins, ["chrome-extension://" + ID + "/"]);
  assert.ok(!fs.existsSync(path.join(sb.ffHosts, "com.subvibe.claude.json")), "no Firefox manifest without --firefox");
});

test("--firefox writes only Firefox's manifest; a second id is added, not swapped in; --remove clears it", () => {
  const sb = sandbox();
  let r = piped(sb, ["--firefox"]);
  assert.equal(r.status, 0, r.stderr);
  const f = JSON.parse(fs.readFileSync(path.join(sb.ffHosts, "com.subvibe.claude.json"), "utf8"));
  assert.deepEqual(f.allowed_extensions, ["subvibe@nimanou.com"]);
  assert.ok(!fs.existsSync(path.join(sb.chrome, "NativeMessagingHosts/com.subvibe.claude.json")));
  const ID2 = "ponmlkjihgfedcbaponmlkjihgfedcba";
  assert.equal(piped(sb, [ID]).status, 0); assert.equal(piped(sb, [ID2]).status, 0);
  const m = JSON.parse(fs.readFileSync(path.join(sb.chrome, "NativeMessagingHosts/com.subvibe.claude.json"), "utf8"));
  assert.deepEqual(m.allowed_origins, ["chrome-extension://" + ID + "/", "chrome-extension://" + ID2 + "/"]);
  r = piped(sb, ["--remove"]);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!fs.existsSync(path.join(sb.home, ".subvibe/subvibe-claude-host.pl")));
  assert.ok(!fs.existsSync(path.join(sb.chrome, "NativeMessagingHosts/com.subvibe.claude.json")));
  assert.ok(!fs.existsSync(path.join(sb.ffHosts, "com.subvibe.claude.json")));
});

test("a bad id or a missing claude stops before anything is written", () => {
  const sb = sandbox();
  assert.equal(piped(sb, ["not-an-id"]).status, 2);
  fs.rmSync(path.join(sb.bin, "claude"));
  const r = spawnSync("bash", ["-s", "--", ID], {
    cwd: sb.cwd, input: fs.readFileSync(path.join(ROOT, "bridge/install.sh")), encoding: "utf8",
    env: { PATH: sb.bin + ":/usr/bin:/bin", HOME: sb.home, SUBVIBE_RAW: "file://" + sb.raw },
  });
  assert.equal(r.status, 1); assert.match(r.stderr, /Claude Code isn't installed/);
  assert.ok(!fs.existsSync(path.join(sb.home, ".subvibe")));
});

// publicWebUrl lives in background.js (a service worker, not a module): lift its source out.
const bg = fs.readFileSync(path.join(ROOT, "background.js"), "utf8");
const src = bg.slice(bg.indexOf("function publicWebUrl("), bg.indexOf("\n}\n", bg.indexOf("function publicWebUrl(")) + 2);
const publicWebUrl = new Function(src + "; return publicWebUrl;")();

test("a path to claude with @, $ or a quote in it still gives a bridge that compiles and knows the path", () => {
  const sb = sandbox();
  const odd = path.join(sb.home, "jane@corp $HOME it's");
  fs.mkdirSync(odd); fs.copyFileSync(path.join(sb.bin, "claude"), path.join(odd, "claude")); fs.chmodSync(path.join(odd, "claude"), 0o755);
  fs.rmSync(path.join(sb.bin, "claude"));
  const r = spawnSync("bash", ["-s", "--", ID], { cwd: sb.cwd, input: fs.readFileSync(path.join(ROOT, "bridge/install.sh")), encoding: "utf8",
    env: { PATH: odd + ":/usr/bin:/bin", HOME: sb.home, SUBVIBE_RAW: "file://" + sb.raw } });
  assert.equal(r.status, 0, r.stderr);
  const host = path.join(sb.home, ".subvibe/subvibe-claude-host.pl");
  assert.equal(spawnSync("/usr/bin/perl", ["-c", host], { encoding: "utf8" }).status, 0, "the installed host compiles");
  const body = Buffer.from(JSON.stringify({ type: "ping" })), hdr = Buffer.alloc(4); hdr.writeUInt32LE(body.length);
  const p = spawnSync("/usr/bin/perl", [host], { input: Buffer.concat([hdr, body]), env: { PATH: "/usr/bin:/bin", HOME: sb.home } });
  const reply = JSON.parse(p.stdout.subarray(4).toString("utf8"));
  assert.equal(reply.ok, true, JSON.stringify(reply));
  assert.equal(reply.bin, path.join(odd, "claude"));
});

test("FETCH_SUBS fetches public web addresses only", () => {
  for (const ok of ["https://www.youtube.com/api/timedtext?v=x", "http://cdn.example.org/a.vtt", "https://1.2.3.4/s.srt", "https://[2a00:1450::1]/x.vtt"])
    assert.equal(publicWebUrl(ok), true, ok);
  for (const no of ["file:///etc/passwd", "chrome://settings", "data:text/plain,x", "javascript:1", "ftp://a.com/x",
    "http://localhost:8080/", "http://127.0.0.1/", "http://10.0.0.5/", "http://192.168.1.1/admin", "http://172.20.0.1/",
    "http://169.254.169.254/latest/meta-data", "http://[::1]/", "http://[fd00::1]/", "http://[::ffff:127.0.0.1]/", "http://router/",
    "http://nas.local/", "http://x.internal/", "http://0.0.0.0/", "http://100.64.0.1/", "not a url", "",
    "http://localhost.:8080/admin", "http://printer.local./", "http://foo.internal./", "http://router./"])
    assert.equal(publicWebUrl(no), false, no);
});
