// Store promo video: records one browser window with the Mac's sound through CineForge's companion bridge, after a spoken countdown, until a stop file appears.
//   node tools/store-video/record-take.mjs <longest seconds> <countdown seconds> <part of the window title> <stop file>
// The take lands in CineForge's open project (README.md has the whole recipe, the cut and the film's credit line).
import fs from "node:fs"; import os from "node:os"; import { execFileSync } from "node:child_process";
const [most = "600", count = "10", titlePart = "Sintel", stopFile] = process.argv.slice(2);
const port = fs.readFileSync(os.homedir() + "/Library/Application Support/CineForge/aibridge.port", "utf8").trim();
const B = async (verb, body = {}) => (await fetch(`http://127.0.0.1:${port}/ai/${verb}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const banner = (text) => { try { execFileSync("osascript", ["-e", `display notification ${JSON.stringify(text)} with title "SubVibe take"`]); } catch (e) {} };
const speak = (text) => { try { execFileSync("say", ["-r", "190", text]); } catch (e) {} };
const find = async () => (await B("listCaptureWindows")).find((x) => /Brave/i.test(x.app) && String(x.title).includes(titlePart));
try { fs.unlinkSync(stopFile); } catch (e) {}
let w = await find();
if (!w) { console.log("no Brave window with '" + titlePart + "' in its title"); process.exit(1); }
banner(`Recording starts in ${count} seconds`); speak(`Recording starts in ${count} seconds`);
for (let n = +count; n >= 1; n--) { const t0 = Date.now(); if (n <= 5 || n % 5 === 0) { banner(String(n)); speak(String(n)); } await wait(Math.max(0, 1000 - (Date.now() - t0))); }
w = (await find()) || w;
const rec = await B("startScreenRecording", { windowId: +w.id, audioIndex: 0 });
console.log("start:", JSON.stringify(rec));
if (!rec.recordingId) process.exit(1);
banner("Recording. Take your time; write stop when you are done.");
const t0 = Date.now();
while (Date.now() - t0 < +most * 1000 && !fs.existsSync(stopFile)) await wait(500);
const done = await B("stopScreenRecording", { recordingId: rec.recordingId });
console.log("stop after", Math.round((Date.now() - t0) / 1000), "s:", JSON.stringify(done));
banner("Recording finished"); speak("Recording finished");
