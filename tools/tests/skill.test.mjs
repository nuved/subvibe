// shared/skill.js: the model's answers → one skill (frame numbers → times, repeats dropped),
// and the folder it writes (SKILL.md frontmatter, references, frames), zipped and checked by unzip.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import "../../shared/skill.js";
import "../../shared/zip.js";

const K = globalThis.SV_SKILL;

const clips = [
  { title: "Eigenvectors | Chapter 14", url: "https://www.youtube.com/watch?v=PFDu9oVAE-g", startSec: 30, lines: [{ ms: 0, o: "Eigenvectors stay on their own span." }, { ms: 4200, o: "A v equals lambda v." }], frames: [{ ms: 1500 }, { ms: 9000 }] },
  { title: "Lecture 21", url: "https://archive.org/details/x", startSec: 0, lines: [{ ms: 1000, o: "Det of A minus lambda I is zero." }], frames: [{ ms: 61000 }] },
];
const answers = [
  { language: "en", ideas: [
    { title: "What an eigenvector is", explain: "A vector that stays on its span.", quotes: [{ ms: 0, text: "Eigenvectors stay on their own span." }], frame: 1, latex: ["A\\vec v = \\lambda \\vec v"] },
    { title: "No picture", explain: "x", quotes: [], frame: 7, latex: [] },
  ], examples: [{ title: "Find the eigenvalues of a 2×2", steps: ["Write A − λI", "Set det = 0"], latex: ["\\det(A-\\lambda I)=0"], frame: 0 }] },
  { language: "en", ideas: [
    { title: "What an eigenvector is (again)", explain: "repeat", quotes: [], frame: 0, latex: [] },
    { title: "The characteristic polynomial", explain: "det(A − λI) = 0 gives the eigenvalues.", quotes: [{ ms: 1000, text: "Det of A minus lambda I is zero." }], frame: 0, latex: ["\\det(A-\\lambda I)=0"] },
  ], examples: [] },
];

test("assemble: frame numbers become the clip's frame times, out-of-range ones none, repeats dropped", () => {
  const sk = K.assemble(clips, answers, { name: "Eigen Vectors: 3B1B!", description: "Eigenvectors. Use when checking an exercise.", overview: "o", drop: [{ clip: 1, idea: 0 }] });
  assert.equal(sk.name, "eigen-vectors-3b1b");
  assert.deepEqual(sk.ideas.map((x) => [x.clip, x.title, x.frame]), [[0, "What an eigenvector is", 9000], [0, "No picture", null], [1, "The characteristic polynomial", 61000]]);
  assert.equal(sk.examples[0].frame, 1500);
  assert.equal(sk.lang, "en");
});

test("files: SKILL.md has valid frontmatter, short; references and frames named by clip and time", () => {
  const sk = K.assemble(clips, answers, { name: "eigenvectors", description: 'Covers "eigenvectors": use when checking work', overview: "Two clips on eigenvectors.", drop: [{ clip: 1, idea: 0 }] });
  sk.tr = { lang: "fa", langName: "Persian", ideas: sk.ideas.map((x) => ({ title: "ف " + x.title, explain: "توضیح", quotes: x.quotes.map(() => "ترجمه") })), examples: [{ title: "مثال", steps: ["یک", "دو"] }] };
  const fl = K.files(sk);
  const paths = fl.map((f) => f.path).sort();
  assert.deepEqual(paths, [
    "eigenvectors/SKILL.md", "eigenvectors/assets/frames/01-0m02s.jpg", "eigenvectors/assets/frames/01-0m09s.jpg", "eigenvectors/assets/frames/02-1m01s.jpg",
    "eigenvectors/references/concepts.fa.md", "eigenvectors/references/concepts.md", "eigenvectors/references/examples.fa.md", "eigenvectors/references/examples.md", "eigenvectors/references/transcript.md",
  ]);
  const md = fl.find((f) => f.path.endsWith("SKILL.md")).text;
  const fm = md.match(/^---\nname: ([a-z0-9-]+)\ndescription: (.+)\n---\n/);
  assert.ok(fm, md.slice(0, 200));
  assert.equal(fm[1], "eigenvectors");
  assert.equal(JSON.parse(fm[2]), 'Covers "eigenvectors": use when checking work', "the description is a quoted scalar YAML reads back");
  assert.match(md, /1\. What an eigenvector is\n2\. No picture\n3\. The characteristic polynomial/);
  assert.match(md, /references\/concepts\.fa\.md/);
  assert.match(md, /watch\?v=PFDu9oVAE-g&t=30/);
  const c = fl.find((f) => f.path.endsWith("references/concepts.md")).text;
  assert.match(c, /> Eigenvectors stay on their own span\. — clip 1, 0:00/);
  assert.match(c, /\$\$\nA\\vec v = \\lambda \\vec v\n\$\$/);
  assert.match(c, /!\[0:09\]\(\.\.\/assets\/frames\/01-0m09s\.jpg\)/);
  const cfa = fl.find((f) => f.path.endsWith("concepts.fa.md")).text;
  assert.match(cfa, /> Eigenvectors stay on their own span\. — clip 1, 0:00\n>\n> ترجمه/, "the original line stays, the translation under it");
  const t = fl.find((f) => f.path.endsWith("transcript.md")).text;
  assert.match(t, /Source: https:\/\/www\.youtube\.com\/watch\?v=PFDu9oVAE-g \(from 0:30\)\n\n\[0:00\] Eigenvectors/);
});

test("one clip, no examples, no translation: no examples file, no clip numbers in quotes", () => {
  const sk = K.assemble([clips[0]], [{ language: "en", ideas: [answers[0].ideas[0]], examples: [] }], { name: "", description: "d", overview: "", drop: [] });
  assert.equal(sk.name, "eigenvectors-chapter-14", "falls back to the clip title");
  const fl = K.files(sk);
  assert.ok(!fl.some((f) => /examples/.test(f.path)));
  assert.match(fl.find((f) => f.path.endsWith("concepts.md")).text, /span\. — 0:00/);
  assert.equal(K.slug("   "), "video-skill");
  assert.equal(K.slug("Ünïcode — Café"), "unicode-cafe");
});

test("the zip unpacks to the folder (unzip -t)", { skip: spawnSync("unzip", ["-v"]).status !== 0 }, () => {
  const sk = K.assemble(clips, answers, { name: "eigenvectors", description: "d", overview: "o", drop: [] });
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
  const entries = K.files(sk).map((f) => ({ name: f.path, bytes: f.text != null ? new TextEncoder().encode(f.text) : jpeg }));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "svskill-"));
  const zp = path.join(dir, "s.zip"); fs.writeFileSync(zp, globalThis.SV_ZIP.build(entries));
  const r = spawnSync("unzip", ["-t", zp], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /eigenvectors\/SKILL\.md/);
});

test("langCode: codes stay, names become codes, nonsense becomes nothing", () => {
  assert.deepEqual(["en", "EN-us", "English", "Deutsch", "fa", "Klingon", ""].map(K.langCode), ["en", "en", "en", "de", "fa", "", ""]);
  const sk = K.assemble([clips[0]], [{ language: "English", ideas: [answers[0].ideas[0]], examples: [] }], { name: "x", description: "d", overview: "", drop: [] });
  assert.equal(sk.lang, "en");
});
