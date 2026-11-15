// SubVibe — Video → Skill: which video frames to keep as "board" stills (pure logic,
// node-testable: tools/tests/skillframes.test.mjs; tuned on tools/skill-frames/, see its README).
// Fed a small grey copy of the picture twice a second. A frame is kept when the picture has
// held still for HOLD_MS (so a half-drawn line or a slide mid-transition isn't kept) and it
// differs enough from the last kept frame (a new slide, new lines on the board, the camera
// moved to another board). Spec: docs/superpowers/specs/2026-11-14-video-to-skill-design.md
(function (g) {
  const W = 64, H = 36;          // the grey copy's size: big enough for a new line of chalk
  const PIX = 24;                // a pixel "changed" when its grey level moved more than this (compression noise is < 15)
  const DEFAULTS = {
    still: 0.03,                 // fraction of changed pixels between two samples that still counts as "holding still"
                                 // (a lecturer walking past changes 3–8%; a cut or a pan 20%+)
    holdMs: 1000,                // how long the picture must hold before it is kept
    change: 0.04,                // fraction that must differ from the last kept frame
    minGapMs: 2500,              // never two kept frames closer than this
    recent: 4,                   // compared with this many kept frames: an animation returns to a picture it showed before
  };

  function diff(a, b) {
    if (!a || !b || a.length !== b.length) return 1;
    let c = 0;
    for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > PIX) c++;
    return c / a.length;
  }

  // RGBA pixels (as from getImageData on a W×H canvas) → grey levels.
  function grey(rgba) {
    const n = rgba.length >> 2, out = new Uint8Array(n);
    for (let i = 0; i < n; i++) out[i] = (rgba[i * 4] * 77 + rgba[i * 4 + 1] * 150 + rgba[i * 4 + 2] * 29) >> 8;
    return out;
  }

  // A nearly flat picture (black between scenes, a fade) is never a board.
  function flat(gr) {
    let lo = 255, hi = 0;
    for (let i = 0; i < gr.length; i++) { const v = gr[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
    return hi - lo < 24;
  }

  function detector(opts) {
    const o = Object.assign({}, DEFAULTS, opts || {});
    let prev = null, stillSince = -1, keptAt = -Infinity, armed = true;
    const kept = [];
    // → true when this sample should be kept.
    return function push(gr, ms) {
      const d = prev ? diff(gr, prev) : 1;
      prev = gr;
      if (d > o.still) { stillSince = -1; armed = true; return false; }
      if (stillSince < 0) stillSince = ms;
      if (!armed || ms - stillSince < o.holdMs || ms - keptAt < o.minGapMs || flat(gr)) return false;
      if (kept.some((k) => diff(gr, k) < o.change)) { armed = false; return false; } // a board already kept: wait for the next motion
      kept.push(gr); if (kept.length > o.recent) kept.shift();
      keptAt = ms; armed = false;
      return true;
    };
  }

  g.SV_SKILLFRAMES = { W, H, PIX, DEFAULTS, diff, grey, flat, detector };
})(globalThis);
