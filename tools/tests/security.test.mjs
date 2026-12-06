// Safety checks over what ships: the files build.sh packs, the manifest of both editions, and the places
// where a web page or another site can talk to the extension. They fail on a change that weakens one of
// these, so it is made on purpose and shows up in review, not by accident. CodeQL (.github/workflows/
// codeql.yml) looks deeper at the code itself; these are the rules specific to an extension.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { readZip } from "../verify/verify.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const rd = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");

// The tracked files a package carries: build.sh's excludes, applied to `git ls-files`.
const SHIPPED = execFileSync("git", ["ls-files"], { cwd: ROOT, encoding: "utf8" }).split("\n").filter(Boolean)
  .filter((p) => !/^(tools|docs|service|build|\.github)\//.test(p) && !/\.md$/.test(p) && !/(^|\/)\./.test(p) && p !== "build.sh" && p !== "icons/icon.svg");
const CODE = SHIPPED.filter((p) => /\.(js|html)$/.test(p));

test("no code is built from strings, and no script comes from the network", () => {
  const bad = [];
  for (const p of CODE) {
    const s = rd(p);
    const rules = [
      [/\beval\s*\(/, "eval("],
      [/\bnew\s+Function\s*\(/, "new Function("],
      [/\bdocument\.write(ln)?\s*\(/, "document.write("],
      [/\bset(Timeout|Interval)\s*\(\s*["'`]/, "setTimeout/setInterval with a string"],
      [/importScripts\s*\(\s*["'`]https?:/, "importScripts from the network"],
      [/<script[^>]+src\s*=\s*["']?(https?:)?\/\//i, "<script src> from the network"],
      [/\bimport\s*\(\s*["'`]https?:/, "import() from the network"],
    ];
    for (const [re, what] of rules) if (re.test(s)) bad.push(p + ": " + what);
  }
  assert.deepEqual(bad, [], "Chrome Web Store rules and MV3 forbid code that isn't in the package");
});

test("the extension pages' CSP allows only the package's own scripts", () => {
  const csp = JSON.parse(rd("manifest.json")).content_security_policy || {};
  const ext = String(csp.extension_pages || "");
  const scriptSrc = (ext.match(/script-src([^;]*)/) || [, ""])[1].trim().split(/\s+/);
  assert.deepEqual(scriptSrc, ["'self'"], "script-src: " + ext);
  assert.doesNotMatch(ext, /unsafe-(eval|inline)|https?:|\*/);
  assert.equal(csp.sandbox, undefined, "no sandboxed pages with their own looser CSP");
});

test("the store edition asks for exactly the permissions its users already granted", () => {
  // A new permission or site makes Chrome disable SubVibe for everyone until they accept it, and widens
  // what the extension can reach. If the change is meant, update tools/tests/store-permissions.json in
  // the same commit and say why in its message.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sv-perm-"));
  try {
    execFileSync("bash", ["build.sh", "--store"], { cwd: ROOT, env: { ...process.env, SUBVIBE_OUT_DIR: dir }, stdio: "ignore" });
    const zip = fs.readdirSync(dir).find((f) => f.endsWith(".zip"));
    const m = JSON.parse(readZip(fs.readFileSync(path.join(dir, zip))).get("manifest.json").toString("utf8"));
    const got = {
      permissions: [...(m.permissions || [])].sort(),
      optional_permissions: [...(m.optional_permissions || [])].sort(),
      host_permissions: [...(m.host_permissions || [])].sort(),
      optional_host_permissions: [...(m.optional_host_permissions || [])].sort(),
      content_script_matches: [...new Set((m.content_scripts || []).flatMap((c) => c.matches))].sort(),
      externally_connectable: m.externally_connectable ?? null,
    };
    assert.deepEqual(got, JSON.parse(rd("tools/tests/store-permissions.json")));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("only SubVibe's own tips site can message the extension from the web, and only with a checked token", () => {
  const m = JSON.parse(rd("manifest.json"));
  assert.deepEqual(m.externally_connectable, { matches: ["https://tips.nimanou.com/*"] });
  const bg = rd("background.js");
  const listeners = bg.match(/onMessageExternal\.addListener\(\(msg, sender, reply\) => \{[\s\S]{0,400}/g) || [];
  assert.equal(listeners.length, 1, "one external listener");
  assert.match(listeners[0], /sender\.url[\s\S]*startsWith\(COMMUNITY_URL \+ "\/"\)/, "checks who sent it");
  assert.match(listeners[0], /\.test\(t\)/, "checks the token's shape before storing it");
  assert.doesNotMatch(bg, /onConnectExternal/, "no open external port");
});

test("every listener for page messages ignores messages from other windows (iframes, ads)", () => {
  const bad = [];
  for (const p of CODE.filter((p) => p.endsWith(".js"))) {
    const s = rd(p);
    const re = /addEventListener\(\s*["']message["']\s*,\s*(\w+|\((\w+)\)\s*=>\s*\{|(\w+)\s*=>)/g;
    let m;
    while ((m = re.exec(s))) {
      let body;
      if (/^\w+$/.test(m[1])) { // a named handler: its definition
        const def = s.match(new RegExp("(const|let|function)\\s+" + m[1] + "\\b[^\\n]*"));
        body = def ? def[0] : "";
      } else body = s.slice(m.index, m.index + 300);
      if (!/\.source\s*[!=]==\s*window/.test(body)) bad.push(p + ":" + s.slice(0, m.index).split("\n").length);
    }
  }
  assert.deepEqual(bad, [], "a window 'message' listener must check ev.source === window first");
});

test("content scripts never read an AI key: the worker tells them yes or no (KEY_STATUS)", () => {
  // Content scripts run in the web page's process. The keys stay in the extension's own pages and worker.
  const bad = [];
  for (const p of CODE.filter((p) => p.startsWith("content/"))) {
    const s = rd(p);
    for (const k of ["apiKey", "geminiKey", "anthropicKey"]) if (new RegExp("\\b" + k + "\\b").test(s)) bad.push(p + ": " + k);
  }
  assert.deepEqual(bad, []);
  const bg = rd("background.js");
  const ks = bg.slice(bg.indexOf('case "KEY_STATUS"'), bg.indexOf("break;", bg.indexOf('case "KEY_STATUS"')));
  assert.match(ks, /sendResponse\(\{ gemini: !!/, "answers booleans");
  assert.doesNotMatch(ks.replace(/!!String\(k\.\w+ \|\| ""\)\.trim\(\)/g, ""), /k\.(geminiKey|apiKey|anthropicKey)/, "and never the key itself");
});

test("a URL a page hands over is fetched only if it is a public web address", () => {
  const bg = rd("background.js");
  const fetchSubs = bg.slice(bg.indexOf('case "FETCH_SUBS"'), bg.indexOf('case "TRANSLATE"'));
  assert.match(fetchSubs, /if \(!publicWebUrl\(msg\.url\)\)/, "the address is checked before the fetch");
  assert.match(fetchSubs, /credentials: "omit"/, "no cookies go with it");
  assert.match(fetchSubs, /!publicWebUrl\(r\.url\)/, "the address after redirects is checked too");
});

test("no key or token is written into the package", () => {
  const bad = [];
  const rules = [/sk-ant-[A-Za-z0-9_-]{20,}/, /\bsk-(proj-)?[A-Za-z0-9]{32,}/, /AIza[0-9A-Za-z_-]{35}/, /\bgh[pousr]_[A-Za-z0-9]{36}\b/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /\bxox[abp]-[A-Za-z0-9-]{20,}/];
  for (const p of SHIPPED) {
    let s;
    try { s = rd(p); } catch { continue; }
    if (s.includes("\u0000")) continue; // a binary file (font, image)
    for (const re of rules) if (re.test(s)) bad.push(p + ": " + re.source.slice(0, 14));
  }
  assert.deepEqual(bad, []);
});

test("the Claude Code bridge host is valid Perl and runs under strict", { skip: !(() => { try { execFileSync("perl", ["-v"], { stdio: "ignore" }); return true; } catch { return false; } })() }, () => {
  const src = rd("bridge/subvibe-claude-host.pl");
  assert.match(src, /^use strict;/m);
  execFileSync("perl", ["-c", path.join(ROOT, "bridge/subvibe-claude-host.pl")], { stdio: "ignore" });
});
