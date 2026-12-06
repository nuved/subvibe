// SubVibe — Live's voice kept on the device and replayed on the picture (pure logic, node-testable;
// tools/tests/livevoice.test.mjs). Attached to globalThis like shared/livemodel.js.
//
// The offscreen page (offscreen-live.js) owns the sound: it hears the tab, gets Live's voice back about
// 3 s later, and, with this file, keeps each spoken sentence ("utterance") with the VIDEO time its source
// speech began. The tab sends the video's clock (time, rate, paused) stamped with a wall clock both pages
// share (performance.timeOrigin + performance.now()). A part of the video that was heard once is
// "covered": there the kept voice plays on the picture and nothing goes to Google.
(function (g) {
  const SEEK_JUMP_MS = 700;    // a clock sample this far from where the last one predicted = a seek
  const HIST_KEEP_MS = 30000;  // clock history kept: longer than any lag we pair across
  const GAP_MS = 400;          // output silence that ends an utterance
  const MAX_UTT_MS = 15000;    // an utterance is cut here even without a pause (continuous speech)
  const PAIR_MIN_MS = 300, PAIR_MAX_MS = 8000; // onset → first voice: the window a real lag lies in
  const RANGE_TAIL_MS = 1000;  // a heard range ends this far behind (lag + this) the voice that has arrived
  const COVER_EDGE_MS = 500;   // leave coverage this early, so the socket is up before the uncovered part
  const SHIFT_MAX_S = 3;

  // ── the video's clock ────────────────────────────────────────────────────────────────────
  // A sample: {wall, videoMs, rate, paused, base, rec}; ingest() adds `epoch`, bumped on a seek or a new video.
  function predict(s, wall) {
    if (!s) return null;
    return s.paused ? s.videoMs : s.videoMs + Math.max(0, wall - s.wall) * (s.rate || 1);
  }
  function ingest(hist, sample, now) {
    const last = hist[hist.length - 1];
    let epoch = last ? last.epoch : 0;
    if (last && (last.base !== sample.base || Math.abs(predict(last, sample.wall) - sample.videoMs) > SEEK_JUMP_MS)) epoch++;
    const s = { ...sample, epoch, rec: sample.rec != null ? !!sample.rec : last ? last.rec : false };
    hist.push(s);
    const cut = (now != null ? now : s.wall) - HIST_KEEP_MS;
    while (hist.length > 2 && hist[1].wall < cut) hist.shift(); // keep the sample in effect at `cut`
    return s;
  }
  // The sample in effect at a wall time (the last one at or before it).
  function sampleAt(hist, wall) {
    for (let i = hist.length - 1; i >= 0; i--) if (hist[i].wall <= wall) return hist[i];
    return null;
  }
  const videoAt = (hist, wall) => { const s = sampleAt(hist, wall); return s ? predict(s, wall) : null; };

  // ── utterances: Live's voice cut at its own pauses ───────────────────────────────────────
  // push({voiced, ms, wall}) → null, or a closed utterance {pieces, firstWall, ms, text}.
  // `pieces` are what was pushed (the caller hangs its audio on them), trailing silence dropped.
  function cutter(opts) {
    const gap = (opts && opts.gapMs) || GAP_MS, max = (opts && opts.maxMs) || MAX_UTT_MS;
    let cur = null;
    const close = () => {
      if (!cur) return null;
      let k = cur.pieces.length;
      while (k > 0 && !cur.pieces[k - 1].voiced) k--;
      const pieces = cur.pieces.slice(0, k);
      const u = { pieces, firstWall: cur.firstWall, ms: pieces.reduce((a, p) => a + p.ms, 0), text: cur.text, cut: cur.cut };
      cur = null;
      return pieces.length ? u : null;
    };
    return {
      push(p) {
        if (!cur) {
          if (!p.voiced) return null;
          cur = { pieces: [p], firstWall: p.wall, silent: 0, ms: p.ms, text: "", cut: false };
          return null;
        }
        cur.pieces.push(p); cur.ms += p.ms;
        cur.silent = p.voiced ? 0 : cur.silent + p.ms;
        if (cur.silent >= gap) return close();
        if (cur.ms >= max) { cur.cut = true; return close(); }
        return null;
      },
      text(t) { if (cur && t) cur.text = t; }, // the voice's words so far, for the line shown on replay
      open: () => !!cur,
      flush: close,
    };
  }

  // ── where an utterance belongs on the video ──────────────────────────────────────────────
  // onsets: [{wall, v, used}] (v = video ms of the speech onset, already back-dated for capture).
  // Picks among the unused onsets 0.3–8 s before the first voice: with a known lag, the one whose lag is
  // nearest to it (the model merges and splits sentences, so "the oldest" drifts); else the oldest.
  // Older unused onsets are spent with it (speech that the model merged into this answer).
  function pair(onsets, firstWall, lagMs) {
    const cands = onsets.filter((o) => !o.used && o.v != null && firstWall - o.wall >= PAIR_MIN_MS && firstWall - o.wall <= PAIR_MAX_MS);
    if (!cands.length) return null;
    let pick = cands[0];
    if (lagMs > 0) for (const o of cands) if (Math.abs(firstWall - o.wall - lagMs) < Math.abs(firstWall - pick.wall - lagMs)) pick = o;
    for (const o of onsets) if (o.wall <= pick.wall) o.used = true;
    return pick;
  }
  // The video ms an utterance starts at: its paired onset; or the one it continues (cut at MAX_UTT_MS);
  // or its first voice minus the lag, read from the clock as it was then — refused when a seek or a
  // pause falls between (the voice then belongs to sound we can't place).
  function place(u, ctx) {
    const withBase = (r, base) => (base ? { ...r, base } : r); // which video it belongs to, when known
    const o = pair(ctx.onsets, u.firstWall, ctx.lagMs);
    if (o) return withBase({ v: Math.round(o.v), how: "onset" }, o.base);
    if (ctx.prev && ctx.prev.cut && Math.abs(u.firstWall - ctx.prev.endWall) < 300) return withBase({ v: Math.round(ctx.prev.v + ctx.prev.ms), how: "continued" }, ctx.prev.base);
    if (!(ctx.lagMs > 0)) return null;
    const w = u.firstWall - ctx.lagMs, a = sampleAt(ctx.hist, w), b = sampleAt(ctx.hist, u.firstWall);
    if (!a || !b || a.epoch !== b.epoch || a.paused || b.paused) return null;
    return withBase({ v: Math.round(predict(a, w)), how: "lag" }, a.base);
  }

  // ── heard ranges: the parts of the video whose voice is kept ─────────────────────────────
  function mergeRanges(list) {
    const r = list.filter((x) => x && x.to > x.from).map((x) => ({ from: x.from, to: x.to })).sort((a, b) => a.from - b.from);
    const out = [];
    for (const x of r) {
      const l = out[out.length - 1];
      if (l && x.from <= l.to + 250) l.to = Math.max(l.to, x.to); else out.push(x);
    }
    return out;
  }
  // Grows the open range from the clock as it was (lag + 1 s) ago: the voice for that moment has arrived.
  // state = {open: {epoch, from, to} | null, done: [ranges]}. Returns true when something changed.
  function growRange(state, hist, now, lagMs) {
    const w = now - Math.max(lagMs || 0, 1500) - RANGE_TAIL_MS;
    const s = sampleAt(hist, w);
    const open = state.open;
    if (!s || !s.rec) { if (open) { state.done = mergeRanges(state.done.concat(open)); state.open = null; return true; } return false; }
    const v = predict(s, w);
    if (open && open.epoch === s.epoch && open.base === s.base) {
      if (v > open.to) { open.to = v; return true; }
      return false;
    }
    if (open) state.done = mergeRanges(state.done.concat(open));
    // A new range starts where recording of this epoch started (the first rec sample of it).
    let first = s;
    for (const h of hist) if (h.epoch === s.epoch && h.rec && h.wall <= w) { first = h; break; }
    state.open = { epoch: s.epoch, base: s.base, from: first.videoMs, to: v };
    return true;
  }
  const allRanges = (state) => mergeRanges(state.done.concat(state.open ? [state.open] : []));
  function covered(ranges, t) {
    for (const r of ranges) if (t >= r.from && t < r.to - COVER_EDGE_MS) return true;
    return false;
  }
  const inRanges = (ranges, t) => ranges.some((r) => t >= r.from - 250 && t < r.to);

  // ── replay ───────────────────────────────────────────────────────────────────────────────
  // items: [{v, ms}] sorted or not; t = video ms now; shiftS = the − / + nudge (s, + = later).
  // Returns what should be sounding now or start within `aheadMs`: {item, at (video ms the sound starts,
  // shift included), offsetMs (into the clip, when it is already under way)}.
  function due(items, t, shiftS, aheadMs) {
    const sh = clampShift(shiftS) * 1000, out = [];
    for (const it of items) {
      const at = it.v + sh;
      if (at <= t + (aheadMs || 500) && at + it.ms > t + 30) out.push({ item: it, at, offsetMs: Math.max(0, t - at) });
    }
    return out.sort((a, b) => a.at - b.at);
  }
  const clampShift = (s) => Math.max(-SHIFT_MAX_S, Math.min(SHIFT_MAX_S, Math.round((+s || 0) * 10) / 10));

  // Stored keys: "<base>:live:<target>#<video ms>"; the heard ranges under "<base>:live:<target>:ranges".
  const prefix = (base, target) => `${base}:live:${target}`;
  const keyOf = (base, target, v) => `${prefix(base, target)}#${Math.max(0, Math.round(v))}`;
  const vOfKey = (k) => { const m = /#(\d+)$/.exec(String(k || "")); return m ? +m[1] : null; };
  // Kept utterances a new one replaces: the same speech heard again lands within 1.5 s of the old start.
  const replaced = (items, v, ms) => items.filter((it) => Math.abs(it.v - v) < 1500 || (it.v > v && it.v < v + ms - 300));

  // ── the voice's words on replay ──────────────────────────────────────────────────────────
  // A line is one finished turn of the voice's transcript, kept with the span of video its sentences cover:
  // {v, end, text}. On replay the whole line is known, so it is shown page by page at the pace it is spoken
  // instead of growing word by word (the first viewing's only option).
  // Pages are cut from the START at word ends, like offscreen-live.js displayPage, so a page never re-wraps.
  function pages(text, cap) {
    const out = [];
    let page = "", at = 0, pos = 0;
    for (const w of String(text || "").trim().split(/\s+/).filter(Boolean)) {
      const full = page.length + 1 + w.length > cap;
      const sentenceDone = page.length >= cap * 0.55 && /[.!?\u061f\u3002\u2026]["')\]]?$/.test(page);
      if (page && (full || sentenceDone)) { out.push({ text: page, at }); page = w; at = pos; }
      else page = page ? page + " " + w : w;
      pos += w.length + 1;
    }
    if (page) out.push({ text: page, at });
    return out.map((p) => ({ ...p, frac: pos ? p.at / pos : 0 }));
  }
  // The page to show at video time t: the line covering t (held 1.5 s after its last sentence), and the page
  // whose share of the words matches the share of the line's time gone by. null = nothing to show.
  function lineAt(lines, t, shiftS, cap, field) {
    const sh = clampShift(shiftS) * 1000;
    for (const l of lines) {
      const a = l.v + sh, b = Math.max(l.end, l.v + 1000) + sh;
      if (t < a || t >= b + 1500) continue;
      const ps = pages(l[field || "text"], cap || 90);
      if (!ps.length) return null;
      const f = Math.min(1, (t - a) / (b - a));
      let pick = ps[0];
      for (const p of ps) if (p.frac <= f) pick = p;
      return pick.text;
    }
    return null;
  }
  // Which kept sentences a finished line spans: those whose voice began between the line's first words
  // (with 2.5 s of slack: the words can trail the voice) and its end.
  function spanOf(placed, line) {
    const hit = placed.filter((u) => u.firstWall >= line.firstWall - 2500 && u.firstWall <= line.lastWall + 500);
    if (!hit.length) return null;
    return { v: Math.min(...hit.map((u) => u.v)), end: Math.max(...hit.map((u) => u.v + u.ms)), base: hit[0].base };
  }
  // A new line replaces kept lines it overlaps (the same speech heard again).
  const mergeLines = (lines, l) => lines.filter((x) => x.end <= l.v || x.v >= l.end).concat(l).sort((a, b) => a.v - b.v);

  g.SV_LIVEVOICE = { pages, lineAt, spanOf, mergeLines, SEEK_JUMP_MS, GAP_MS, COVER_EDGE_MS, SHIFT_MAX_S, predict, ingest, sampleAt, videoAt, cutter, pair, place, mergeRanges, growRange, allRanges, covered, inRanges, due, clampShift, prefix, keyOf, vOfKey, replaced };
})(globalThis);
