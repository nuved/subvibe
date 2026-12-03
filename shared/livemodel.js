// SubVibe — which Gemini Live Translate model a Live session asks for, and what it falls
// back to when Google refuses that one at setup (pure logic, node-testable;
// tools/tests/livemodel.test.mjs). Attached to globalThis like shared/cli.js.
(function (g) {
  // Stable since 2026-12-02 (aistudio.google.com/docs/models/gemini-4-live-translate):
  // "a drop-in upgrade from gemini-3.5-live-translate-preview", same setup message, same
  // price, first words in under 2 s instead of over 3.
  const CURRENT = "gemini-4-live-translate";
  // Still served, no shutdown date announced (docs/deprecations, read 2026-12-03).
  const PREVIOUS = "gemini-3.5-live-translate-preview";
  // Ids SubVibe itself stored or sent before: nobody picked them (there is no picker), so
  // they move to the current model. "gemini-3.5-live-translate" (no -preview) was the id
  // the first release shipped, which Google rejects at setup.
  const OURS = ["", "gemini-3.5-live-translate", PREVIOUS];

  // The model to ask for, given what the popup stored. An id set by hand is kept.
  function resolve(stored) {
    const s = String(stored || "").trim().replace(/^models\//, "");
    return OURS.includes(s) ? CURRENT : s;
  }
  // The model to try once when `model` is refused before any session opened; "" = none.
  function fallbackOf(model) { return model === CURRENT ? PREVIOUS : ""; }
  const isTranslate = (model) => /live-translate/.test(String(model || ""));

  // ── The note for the interpreter ──────────────────────────────────────────────────────
  // Gemini 4 Live Translate takes a systemInstruction at setup "to provide custom translation
  // context (such as glossaries, terminology, and register)": aistudio.google.com/docs/
  // live-api/live-translate#system-instructions. It can only guide the translation, must agree
  // with the target language, and can't be changed during a session. The 3.5 preview takes none.
  const takesInstruction = (model) => model === CURRENT;
  const one = (v, max) => String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, max);
  const quote = (v, max) => one(v, max).replace(/["«»]/g, "'");

  // A briefing a text model wrote ({ about, register, names[], terms[{ from, to }] }) as plain
  // sentences. Anything missing is left out; nothing is invented here.
  function briefText(b) {
    if (!b || typeof b !== "object") return "";
    const out = [];
    const about = one(b.about, 240), register = one(b.register, 200);
    if (about) out.push(/[.!?]$/.test(about) ? about : about + ".");
    if (register) out.push(/[.!?]$/.test(register) ? register : register + ".");
    const names = (Array.isArray(b.names) ? b.names : []).map((n) => quote(n, 40)).filter(Boolean).slice(0, 12);
    if (names.length) out.push("Names you will hear, to keep as they are: " + names.join(", ") + ".");
    const terms = (Array.isArray(b.terms) ? b.terms : []).map((t) => t && [quote(t.from, 50), quote(t.to, 60)]).filter((t) => t && t[0] && t[1]).slice(0, 10);
    if (terms.length) out.push("Translate these terms the same way every time: " + terms.map(([a, z]) => '"' + a + '" as "' + z + '"').join("; ") + ".");
    return out.join(" ").slice(0, 1100);
  }

  // The whole note: what the video is, the briefing if there is one, and the listener's own
  // kept names and terms (Translation options). "" when there is nothing to tell.
  function instruction(o) {
    o = o || {};
    const title = quote(o.title, 160), brief = one(o.brief, 1100), terms = one(o.keepTerms, 300);
    if (!title && !brief && !terms) return "";
    const target = one(o.target, 40) || "the target language";
    let s = "You are interpreting the sound of a video into " + target + " for one listener who is watching it.";
    if (title) s += ' The video is titled "' + title + '".';
    if (brief) s += " " + brief;
    if (o.keepNames !== false) s += " Say the names of people, places, companies and products as they are spoken; do not translate them.";
    if (terms) s += " Keep these exact terms unchanged: " + terms + ".";
    return s;
  }

  g.SV_LIVEMODEL = { CURRENT, PREVIOUS, resolve, fallbackOf, isTranslate, takesInstruction, briefText, instruction };
})(globalThis);
