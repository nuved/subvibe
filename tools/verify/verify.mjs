#!/usr/bin/env node
// Checks that the SubVibe you get from the Chrome Web Store is the published source, file by file.
// Node 18+, no packages, nothing to install. It only reads: Google's public download of the store package
// (or your installed copy) and the matching GitHub release of nuved/subvibe.
//
//   node tools/verify/verify.mjs                      the package the Chrome Web Store serves today
//   node tools/verify/verify.mjs --installed          your installed copy (Chrome, Brave, Edge, Chromium profiles)
//   node tools/verify/verify.mjs --dir <folder>       an unpacked copy anywhere (…/Extensions/<id>/<version>_0)
//   node tools/verify/verify.mjs --crx <file.crx>     a .crx you downloaded yourself
//   … --ref <zip>                                     compare with a zip you built (./build.sh --store) instead of
//                                                     the GitHub release asset
//
// What may differ, and why: the store adds `update_url` and `key` to manifest.json and a `_metadata/` folder
// (its own signature of the files); Chrome adds nothing else. Every other file must be byte-identical to the
// release's subvibe-store-v<version>.zip, which GitHub Actions built from the tag (see README, "Check your copy").
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";

const STORE_ID = "lmlnalcdaojhipggkcgdpibobbolbfne";
const REPO = "nuved/subvibe";
const STORE_ADDS = ["update_url", "key"]; // manifest fields the Web Store writes into the package it serves

// ── a small zip reader (stored and deflated entries; what zip and the Web Store write) ──
export function readZip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("not a zip (no end record)");
  const n = buf.readUInt16LE(eocd + 10), cdOff = buf.readUInt32LE(eocd + 16);
  const files = new Map();
  let p = cdOff;
  for (let k = 0; k < n; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("bad central directory");
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20);
    const nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32), lho = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nlen);
    p += 46 + nlen + xlen + clen;
    if (name.endsWith("/")) continue;
    const ln = buf.readUInt16LE(lho + 26), lx = buf.readUInt16LE(lho + 28), start = lho + 30 + ln + lx;
    const raw = buf.subarray(start, start + csize);
    files.set(name, method === 0 ? Buffer.from(raw) : method === 8 ? zlib.inflateRawSync(raw) : (() => { throw new Error(name + ": compression " + method); })());
  }
  return files;
}
// A .crx (version 3) is a header and then a zip.
export function crxToZip(buf) {
  if (buf.toString("latin1", 0, 4) !== "Cr24") return buf; // already a zip
  const ver = buf.readUInt32LE(4);
  if (ver === 3) return buf.subarray(12 + buf.readUInt32LE(8));
  if (ver === 2) return buf.subarray(16 + buf.readUInt32LE(8) + buf.readUInt32LE(12));
  throw new Error("unknown crx version " + ver);
}
function readDir(dir) {
  const files = new Map();
  const walk = (d, rel) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const r = rel ? rel + "/" + e.name : e.name;
      if (e.isDirectory()) walk(path.join(d, e.name), r);
      else if (e.isFile()) files.set(r, fs.readFileSync(path.join(d, e.name)));
    }
  };
  walk(dir, "");
  return files;
}
const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
// JSON with sorted keys, so the store's reformatting of manifest.json doesn't count as a change.
const canon = (v) => Array.isArray(v) ? "[" + v.map(canon).join(",") + "]" : v && typeof v === "object" ? "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + canon(v[k])).join(",") + "}" : JSON.stringify(v);
const isNoise = (p) => p.startsWith("_metadata/") || /(^|\/)\.DS_Store$/.test(p);

// Compares a package (Map path → bytes) with the reference zip's files. Returns {ok, same, lines}.
export function compare(got, ref) {
  const lines = [];
  let same = 0, bad = 0;
  for (const [p, b] of ref) {
    if (!got.has(p)) { lines.push("MISSING   " + p); bad++; continue; }
    if (p === "manifest.json") {
      let a, r;
      try { a = JSON.parse(got.get(p).toString("utf8")); r = JSON.parse(b.toString("utf8")); } catch { lines.push("DIFFERENT manifest.json (not readable JSON)"); bad++; continue; }
      const added = STORE_ADDS.filter((k) => k in a && !(k in r));
      for (const k of STORE_ADDS) if (!(k in r)) delete a[k];
      if (canon(a) === canon(r)) { same++; lines.push("same      manifest.json" + (added.length ? "  (set aside, added by the store: " + added.join(", ") + ")" : "")); }
      else { lines.push("DIFFERENT manifest.json (beyond " + STORE_ADDS.join(", ") + ")"); bad++; }
      continue;
    }
    if (sha(got.get(p)) === sha(b)) same++;
    else { lines.push("DIFFERENT " + p); bad++; }
  }
  for (const p of got.keys()) if (!ref.has(p) && !isNoise(p)) { lines.push("EXTRA     " + p); bad++; }
  const meta = [...got.keys()].filter((p) => p.startsWith("_metadata/"));
  if (meta.length) lines.push("set aside " + meta.join(", ") + "  (the store's signature of the files)");
  return { ok: bad === 0, same, bad, lines };
}

async function get(url) {
  const r = await fetch(url, { headers: { "user-agent": "subvibe-verify" }, redirect: "follow" });
  if (!r.ok) throw new Error(r.status + " " + url);
  return Buffer.from(await r.arrayBuffer());
}
function installedDirs() {
  const h = os.homedir(), roots = [];
  if (process.platform === "darwin") for (const b of ["Google/Chrome", "Google/Chrome Beta", "BraveSoftware/Brave-Browser", "Microsoft Edge", "Chromium"]) roots.push(path.join(h, "Library/Application Support", b));
  else if (process.platform === "win32") { const l = process.env.LOCALAPPDATA || path.join(h, "AppData/Local"); for (const b of ["Google/Chrome/User Data", "BraveSoftware/Brave-Browser/User Data", "Microsoft/Edge/User Data", "Chromium/User Data"]) roots.push(path.join(l, b)); }
  else for (const b of ["google-chrome", "google-chrome-beta", "BraveSoftware/Brave-Browser", "microsoft-edge", "chromium"]) roots.push(path.join(h, ".config", b));
  const out = [];
  for (const r of roots) {
    let profiles = [];
    try { profiles = fs.readdirSync(r); } catch { continue; }
    for (const pr of profiles) {
      const ext = path.join(r, pr, "Extensions", STORE_ID);
      let vs = [];
      try { vs = fs.readdirSync(ext); } catch { continue; }
      for (const v of vs) if (fs.existsSync(path.join(ext, v, "manifest.json"))) out.push(path.join(ext, v));
    }
  }
  return out;
}

async function main(argv) {
  const opt = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--installed") opt.installed = true;
    else if (["--dir", "--crx", "--ref"].includes(a)) opt[a.slice(2)] = argv[++i];
    else if (a === "-h" || a === "--help") { console.log(fs.readFileSync(new URL(import.meta.url), "utf8").split("\n").slice(1, 13).map((l) => l.replace(/^\/\/ ?/, "")).join("\n")); return 0; }
    else { console.error("unknown option " + a); return 2; }
  }
  const checks = [];
  if (opt.dir) checks.push({ what: opt.dir, files: readDir(opt.dir) });
  else if (opt.installed) {
    const ds = installedDirs();
    if (!ds.length) { console.error("No installed SubVibe from the Chrome Web Store found in this computer's browser profiles. Use --dir <folder>."); return 2; }
    for (const d of ds) checks.push({ what: d, files: readDir(d) });
  } else if (opt.crx) checks.push({ what: opt.crx, files: readZip(crxToZip(fs.readFileSync(opt.crx))) });
  else {
    const url = "https://clients2.google.com/service/update2/crx?response=redirect&prodversion=131.0&acceptformat=crx2,crx3&x=id%3D" + STORE_ID + "%26installsource%3Dondemand%26uc";
    console.log("Downloading the package the Chrome Web Store serves now…");
    checks.push({ what: "Chrome Web Store, " + STORE_ID, files: readZip(crxToZip(await get(url))) });
  }
  let allOk = true;
  for (const c of checks) {
    const m = c.files.get("manifest.json");
    if (!m) { console.error(c.what + ": no manifest.json"); allOk = false; continue; }
    const ver = JSON.parse(m.toString("utf8")).version;
    let ref, refName;
    if (opt.ref) { ref = readZip(fs.readFileSync(opt.ref)); refName = opt.ref; }
    else {
      refName = `https://github.com/${REPO}/releases/download/v${ver}/subvibe-store-v${ver}.zip`;
      try { ref = readZip(await get(refName)); }
      catch (e) { console.error(`\n${c.what}: version ${ver}, but the GitHub release v${ver} has no store zip (${e.message}).`); allOk = false; continue; }
    }
    const r = compare(c.files, ref);
    console.log(`\n${c.what}\n  version ${ver}, compared with ${refName}`);
    for (const l of r.lines) console.log("  " + l);
    console.log(r.ok
      ? `  ✓ the same: ${r.same} files identical to ${opt.ref ? opt.ref : `release v${ver} (the source at tag v${ver})`}.`
      : `  ✗ NOT the same: ${r.bad} file(s) differ from ${opt.ref ? opt.ref : `release v${ver}`}.${opt.ref ? "" : ` Please report it: https://github.com/${REPO}/issues`}`);
    allOk = allOk && r.ok;
  }
  if (!opt.ref) console.log(`\nFrom 1330.6 on, the release zips carry GitHub's build attestation (built by this repository's release\nworkflow from the tag). To check that too, with the GitHub CLI:\n  gh attestation verify subvibe-store-v<version>.zip --repo ${REPO}`);
  return allOk ? 0 : 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  main(process.argv.slice(2)).then((c) => process.exit(c), (e) => { console.error(e.message || e); process.exit(2); });
}
