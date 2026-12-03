// Runs SV_SKILLFRAMES.detector over a video file (needs ffmpeg) and writes the kept frames as
// JPEGs plus a contact sheet, to tune the thresholds by eye: node tools/skill-frames/run.mjs <video> <outdir> [still change holdMs]
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import "../../shared/skillframes.js";
const F = globalThis.SV_SKILLFRAMES;
const [file, out, still, change, holdMs] = process.argv.slice(2);
const opts = {}; if (still) opts.still = +still; if (change) opts.change = +change; if (holdMs) opts.holdMs = +holdMs;
const raw = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-vf", `fps=2,scale=${F.W}:${F.H}`, "-pix_fmt", "rgba", "-f", "rawvideo", "-"], { maxBuffer: 1 << 28 });
const sz = F.W * F.H * 4, n = raw.length / sz, push = F.detector(opts), keep = [];
for (let i = 0; i < n; i++) if (push(F.grey(raw.subarray(i * sz, (i + 1) * sz)), i * 500)) keep.push(i * 500);
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
keep.forEach((ms, k) => execFileSync("ffmpeg", ["-v", "error", "-ss", String(ms / 1000), "-i", file, "-frames:v", "1", "-vf", "scale=320:-2", path.join(out, String(k).padStart(2, "0") + "-" + (ms / 1000).toFixed(1) + "s.jpg")]));
if (keep.length) execFileSync("ffmpeg", ["-v", "error", "-pattern_type", "glob", "-i", path.join(out, "*.jpg"), "-vf", "tile=5x" + Math.ceil(keep.length / 5), "-frames:v", "1", path.join(out, "sheet.png")]);
console.log(path.basename(file), "samples", n, "kept", keep.length, keep.map((ms) => (ms / 1000).toFixed(0) + "s").join(" "));
