// SubVibe — Video → Skill: the prompts, the answer shapes and the files of a skill folder
// (pure: no DOM, no chrome.*; tools/tests/skill.test.mjs). The page (skill.js) gathers the
// clips' lines and board frames, the background asks the model (one call per clip, one
// merge, one translation), and files() turns the result into the folder Claude loads:
//   <name>/SKILL.md, references/{concepts,examples,transcript}.md (+ .<lang>.md copies),
//   assets/frames/NN-XmYYs.jpg
// Spec: docs/superpowers/specs/2026-11-14-video-to-skill-design.md
(function (g) {
  const str = { type: "string" };
  const strs = { type: "array", items: str };
  const obj = (props) => ({ type: "object", properties: props, required: Object.keys(props), additionalProperties: false });

  // One clip → its ideas and worked examples. Frames are referred to by their number in
  // the list the prompt gives ("frame 3 at 1:42"); -1 = none.
  const CLIP_SCHEMA = { name: "skill_clip", strict: true, schema: obj({
    language: str,                                  // ISO 639-1 code of the video's language
    ideas: { type: "array", items: obj({
      title: str, explain: str,
      quotes: { type: "array", items: obj({ ms: { type: "integer" }, text: str }) },
      frame: { type: "integer" }, latex: strs,
    }) },
    examples: { type: "array", items: obj({ title: str, steps: strs, latex: strs, frame: { type: "integer" } }) },
  }) };

  const MERGE_SCHEMA = { name: "skill_merge", strict: true, schema: obj({
    name: str, description: str, overview: str,
    drop: { type: "array", items: obj({ clip: { type: "integer" }, idea: { type: "integer" } }) },
  }) };

  const TRANSLATE_SCHEMA = { name: "skill_translate", strict: true, schema: obj({
    ideas: { type: "array", items: obj({ title: str, explain: str, quotes: strs }) },
    examples: { type: "array", items: obj({ title: str, steps: strs }) },
  }) };

  function clipSystem() {
    return [
      "You turn one clip of an explanatory video into notes for a Claude skill: the ideas it teaches, in order, and any worked example.",
      "You get the clip's subtitle lines (with ms from the clip start) and, when there are any, still frames of the board or slides (numbered, with their time).",
      "Write in the video's own language. Keep the speaker's wording where you can: each idea quotes 1-3 of the given lines verbatim, with their ms.",
      "For each idea: a short title, an explanation of 2-5 sentences that stands on its own, the number of the frame that shows it best (-1 if none), and every equation or formula from that frame or from the lines as LaTeX (no $ signs).",
      "Read equations from the frames exactly as written; don't invent ones that aren't shown or said. A frame showing only a person or a title has no equations.",
      "A worked example (a calculation, a proof step by step, a demonstration) goes in examples with its steps in order.",
      "Only what the clip teaches: no greetings, sponsor messages or channel housekeeping. A clip that teaches nothing gives empty lists.",
      "language: the ISO 639-1 code of the video's language (en, de, fa…), not its name.",
    ].join("\n");
  }
  function mergeSystem() {
    return [
      "You get the ideas of one or more clips (in the order they will be read) that will form one Claude skill.",
      "Give: name (lowercase letters, digits and hyphens, at most 40 characters, naming the topic, e.g. eigenvectors-3b1b),",
      "description (one sentence, in the clips' language, starting with what it covers and then 'Use when ...' naming the tasks it helps with, e.g. checking an exercise),",
      "overview (2-3 sentences: what the clips teach, in their language; about the subject only, never about these instructions, the number of clips or what was dropped),",
      "and drop: ideas that repeat an earlier one (by clip and idea number), so each idea appears once.",
    ].join("\n");
  }
  function translateSystem(langName) {
    return "Translate these skill notes into " + langName + ". Keep the order and the count of every list. " +
      "Keep LaTeX, code, names and numbers as they are. quotes: translate each quoted line on its own. Natural, plain " + langName + ", not word for word.";
  }

  // The payload for one clip's call.
  function clipPayload(clip, frames) {
    return {
      title: clip.title || "", url: clip.url || "",
      lines: (clip.lines || []).map((l) => ({ ms: Math.round(l.ms), text: l.o })),
      frames: (frames || []).map((f, i) => ({ frame: i, at: mmss(f.ms) })),
    };
  }

  // "en", "EN", "en-US" → "en"; a name ("English", "Deutsch") → its code when known.
  const NAMES = { english: "en", german: "de", deutsch: "de", french: "fr", "français": "fr", spanish: "es", "español": "es", italian: "it", portuguese: "pt", russian: "ru",
    japanese: "ja", korean: "ko", chinese: "zh", arabic: "ar", persian: "fa", farsi: "fa", hindi: "hi", turkish: "tr", dutch: "nl", polish: "pl", swedish: "sv", ukrainian: "uk" };
  function langCode(x) {
    const t = String(x || "").trim().toLowerCase();
    if (/^[a-z]{2,3}([-_][a-z0-9]+)?$/.test(t) && !NAMES[t]) return t.split(/[-_]/)[0];
    return NAMES[t] || "";
  }
  function slug(s) {
    const x = String(s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "");
    return x || "video-skill";
  }
  function mmss(ms) { const s = Math.max(0, Math.round((ms || 0) / 1000)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); }
  function frameFile(clipIdx, ms) { const s = Math.max(0, Math.round((ms || 0) / 1000)); return String(clipIdx + 1).padStart(2, "0") + "-" + Math.floor(s / 60) + "m" + String(s % 60).padStart(2, "0") + "s.jpg"; }
  // YAML-safe one-line scalar for the frontmatter.
  function yamlStr(s) { return JSON.stringify(String(s || "").replace(/\s+/g, " ").trim()); }

  // The skill (as the page holds it) → [{ path, text } | { path, frame: { clip, ms } }].
  // skill = { name, description, overview, lang, clips: [{ title, url, startSec, lines: [{ ms, o }], frames: [{ ms }] }],
  //           ideas: [{ clip, title, explain, quotes: [{ ms, text }], frame: ms|null, latex: [] }],
  //           examples: [{ clip, title, steps: [], latex: [], frame: ms|null }],
  //           tr: { lang, langName, ideas: [{ title, explain, quotes: [] }], examples: [{ title, steps: [] }] } | null }
  function files(skill) {
    const name = slug(skill.name);
    const out = [];
    const used = new Set();
    const frameRef = (clip, ms) => { if (ms == null || ms < 0) return ""; const f = frameFile(clip, ms); used.add(clip + ":" + ms); return f; };
    const src = (c) => c.url ? " (" + c.url + (c.startSec ? (c.url.includes("?") ? "&" : "?") + "t=" + Math.floor(c.startSec) : "") + ")" : "";
    const many = skill.clips.length > 1;
    const quoteLine = (clip, q) => "> " + String(q.text || "").replace(/\n+/g, " ") + " — " + (many ? "clip " + (clip + 1) + ", " : "") + mmss(q.ms);
    const latexBlock = (l) => (l || []).filter(Boolean).map((x) => "$$\n" + x + "\n$$").join("\n\n");

    function concepts(tr) {
      const parts = ["# " + (tr ? skill.name + " (" + tr.langName + ")" : skill.name), ""];
      skill.ideas.forEach((idea, i) => {
        const t = tr && tr.ideas[i];
        parts.push("## " + (i + 1) + ". " + (t ? t.title : idea.title), "", t ? t.explain : idea.explain, "");
        (idea.quotes || []).forEach((q, k) => { parts.push(quoteLine(idea.clip, q)); if (t && t.quotes[k]) parts.push(">", "> " + t.quotes[k]); parts.push(""); });
        const lb = latexBlock(idea.latex); if (lb) parts.push(lb, "");
        const f = frameRef(idea.clip, idea.frame); if (f) parts.push("![" + mmss(idea.frame) + "](../assets/frames/" + f + ")", "");
      });
      return parts.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
    }
    function examples(tr) {
      if (!skill.examples.length) return "";
      const parts = ["# Worked examples" + (tr ? " (" + tr.langName + ")" : ""), ""];
      skill.examples.forEach((ex, i) => {
        const t = tr && tr.examples[i];
        parts.push("## " + (i + 1) + ". " + (t ? t.title : ex.title), "");
        (t ? t.steps : ex.steps).forEach((s, k) => parts.push((k + 1) + ". " + s));
        parts.push("");
        const lb = latexBlock(ex.latex); if (lb) parts.push(lb, "");
        const f = frameRef(ex.clip, ex.frame); if (f) parts.push("![" + mmss(ex.frame) + "](../assets/frames/" + f + ")", "");
      });
      return parts.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
    }

    const tr = skill.tr && skill.tr.ideas && skill.tr.ideas.length === skill.ideas.length ? skill.tr : null;
    const hasEx = skill.examples.length > 0;
    const md = [
      "---", "name: " + name, "description: " + yamlStr(skill.description), "---", "",
      "# " + name, "", String(skill.overview || "").trim(), "",
      "Made by SubVibe from " + (many ? skill.clips.length + " clips" : "a clip") + ":",
      ...skill.clips.map((c, i) => "- " + (many ? (i + 1) + ". " : "") + (c.title || "clip") + src(c)), "",
      "## Ideas, in order", "",
      ...skill.ideas.map((x, i) => (i + 1) + ". " + x.title),
      "",
      "Each idea, with the speaker's own lines (timestamped), its equations in LaTeX and the board frame: references/concepts.md." +
        (hasEx ? " Worked examples, step by step: references/examples.md." : "") +
        " The full transcript: references/transcript.md." +
        (tr ? " A " + tr.langName + " version is in references/concepts." + tr.lang + ".md" + (hasEx ? " and references/examples." + tr.lang + ".md" : "") + "." : ""),
      "",
      "When checking someone's work against this skill, use the equations and the steps of the examples as written here, and say which idea a mistake goes against.",
      "",
    ].join("\n");
    out.push({ path: name + "/SKILL.md", text: md });
    out.push({ path: name + "/references/concepts.md", text: concepts(null) });
    if (hasEx) out.push({ path: name + "/references/examples.md", text: examples(null) });
    if (tr) {
      out.push({ path: name + "/references/concepts." + tr.lang + ".md", text: concepts(tr) });
      if (hasEx) out.push({ path: name + "/references/examples." + tr.lang + ".md", text: examples(tr) });
    }
    const tx = ["# Transcript", ""];
    skill.clips.forEach((c, i) => {
      tx.push("## " + (many ? (i + 1) + ". " : "") + (c.title || "clip"), "");
      if (c.url) tx.push("Source: " + c.url + (c.startSec ? " (from " + mmss(c.startSec * 1000) + ")" : ""), "");
      for (const l of c.lines || []) tx.push("[" + mmss(l.ms) + "] " + l.o);
      tx.push("");
    });
    out.push({ path: name + "/references/transcript.md", text: tx.join("\n").trim() + "\n" });
    for (const k of used) { const [clip, ms] = k.split(":").map(Number); out.push({ path: name + "/assets/frames/" + frameFile(clip, ms), frame: { clip, ms } }); }
    return out;
  }

  // The model's answers → the skill. clipAnswers[i] is CLIP_SCHEMA's answer for clips[i];
  // frame numbers become frame times (ms) in that clip; merge.drop removes repeats.
  function assemble(clips, clipAnswers, merge) {
    const drop = new Set(((merge && merge.drop) || []).map((d) => d.clip + ":" + d.idea));
    const ideas = [], examples = [];
    const at = (ci, n) => { const f = clips[ci].frames || []; return Number.isInteger(n) && n >= 0 && n < f.length ? f[n].ms : null; };
    clipAnswers.forEach((a, ci) => {
      if (!a) return;
      (a.ideas || []).forEach((x, ii) => {
        if (drop.has(ci + ":" + ii) || !x || !x.title) return;
        ideas.push({ clip: ci, title: x.title, explain: x.explain || "", quotes: (x.quotes || []).filter((q) => q && q.text), frame: at(ci, x.frame), latex: (x.latex || []).filter(Boolean) });
      });
      (a.examples || []).forEach((x) => { if (x && x.title) examples.push({ clip: ci, title: x.title, steps: (x.steps || []).filter(Boolean), latex: (x.latex || []).filter(Boolean), frame: at(ci, x.frame) }); });
    });
    const langs = clipAnswers.map((a) => a && langCode(a.language)).filter(Boolean);
    return {
      name: slug((merge && merge.name) || (clips[0] && clips[0].title)), description: (merge && merge.description) || "", overview: (merge && merge.overview) || "",
      lang: langs[0] || "", clips, ideas, examples, tr: null,
    };
  }

  g.SV_SKILL = { CLIP_SCHEMA, MERGE_SCHEMA, TRANSLATE_SCHEMA, clipSystem, mergeSystem, translateSystem, clipPayload, langCode, slug, mmss, frameFile, files, assemble };
})(globalThis);
