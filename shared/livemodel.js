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

  g.SV_LIVEMODEL = { CURRENT, PREVIOUS, resolve, fallbackOf, isTranslate };
})(globalThis);
