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
      since: () => (cur ? cur.firstWall : 0), // when the open utterance's voice began, or 0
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
  // The heard ranges that have a kept voice near. A range says "the session was open while this played"; a sentence
  // is kept only when it could be placed on the video. A part heard with nothing kept (music under the speech
  // leaves no onset to place by, or the voice never came) was replayed as silence, every time, because a covered
  // part is not sent to Google again (operator, 2026-12-09: "kept voice" on the panel and no sound). Such a part
  // is not covered: Google speaks it again.
  // Sentences up to GAP_KEPT_MS apart are one stretch (a speaker's pause). A longer gap is taken for a sentence
  // that was not kept, and is not covered from the moment the sentence before it ends: Google has to hear that
  // speech from its start (seen 2026-12-09: 15 s kept, 5.9 s of nothing, the next kept; a margin each side left
  // most of it silent). A stretch begins LEAD_KEPT_MS before its first sentence.
  const GAP_KEPT_MS = 2500, LEAD_KEPT_MS = 300;
  function backed(ranges, items, gapMs) {
    const gap = gapMs != null ? gapMs : GAP_KEPT_MS;
    const its = (items || []).map((it) => ({ from: it.v, to: it.v + (it.ms || 0) })).sort((x, y) => x.from - y.from);
    const near = [];
    for (const x of its) {
      const l = near[near.length - 1];
      if (l && x.from <= l.to + gap) l.to = Math.max(l.to, x.to); else near.push({ from: x.from - LEAD_KEPT_MS, to: x.to });
    }
    const out = [];
    for (const r of ranges) for (const n of near) { const from = Math.max(r.from, n.from), to = Math.min(r.to, n.to); if (to > from) out.push({ from, to }); }
    return out;
  }
  // Takes [from, to] out of the heard ranges: a sentence spoken there could not be kept. True when something changed.
  function punch(state, from, to) {
    if (!(to > from)) return false;
    let changed = false;
    const done = [];
    for (const r of state.done) {
      if (r.to <= from || r.from >= to) { done.push(r); continue; }
      changed = true;
      if (r.from < from) done.push({ from: r.from, to: from });
      if (r.to > to) done.push({ from: to, to: r.to });
    }
    state.done = done;
    const o = state.open;
    if (o && o.to > from && o.from < to) {
      changed = true;
      if (o.from < from) state.done = mergeRanges(state.done.concat({ from: o.from, to: from }));
      o.from = Math.max(o.from, to); o.to = Math.max(o.to, o.from);
    }
    return changed;
  }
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
  // A fragment must not replace the sentence it is a piece of: leaving a kept part, Google hears the speech from
  // its middle and answers with a few words, which land on a kept sentence several times as long (seen 2026-12-09:
  // 1.8 s took the place of 6.3 s, and left a hole). True when such a sentence is kept where the new one lands.
  const fragmentOf = (items, v, ms) => items.some((it) => Math.abs(it.v - v) < 1500 && it.ms >= 2 * ms);
  const replaced = (items, v, ms) => items.filter((it) => Math.abs(it.v - v) < 1500 || (it.v > v && it.v < v + ms - 300));

  // ── the voice's words on replay ──────────────────────────────────────────────────────────
  // A line is one finished turn of the voice's transcript, kept with the span of video its sentences cover:
  // {v, end, text, orig}. On replay the whole line is known, so it becomes timed cues (cuesOf, below).
  // Pages are cut from the START at word ends, like offscreen-live.js displayPage, at a sentence end once the
  // page is past half full.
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
  // ── kept lines as timed cues (the subtitle engine shows them, content/common.js runCueListMode) ──
  // A kept line is one whole turn; on the video's timeline it becomes cues the engine can show like any
  // subtitle file: the translated words cut into pages (above), the spoken words cut at the same share of
  // the line (snapped to a sentence or clause end near it), and each page timed by where that share of
  // the kept voice falls: the voice's own sentences (items {v, ms}) give the speaking time, so a page never
  // lands in a silence between two of them. Without kept voice, the line's span is shared by length.
  const SENT_END = /[.!?\u061f\u3002\u2026]["'\u201d\u00bb)\]]*$/;
  const CLAUSE_END = /[,;:\u060c\u061b\u3001]["'\u201d\u00bb)\]]*$/;
  // Cuts `text` into fracs.length + 1 pieces near the given shares (0..1, rising) of its characters.
  function cutAt(text, fracs) {
    const words = String(text || "").trim().split(/\s+/).filter(Boolean);
    const ends = []; // character count up to the end of word j
    let n = 0;
    for (const w of words) { n += (n ? 1 : 0) + w.length; ends.push(n); }
    const total = n || 1, tol = 0.12 * total, cuts = [];
    let last = -1; // cut after word index `last`
    for (const f of fracs) {
      const want = f * total;
      let best = -1, bestScore = Infinity;
      for (let j = last + 1; j < words.length - 1; j++) {
        const d = Math.abs(ends[j] - want);
        if (d > tol) { if (ends[j] > want + tol) break; continue; }
        const score = d - (SENT_END.test(words[j]) ? 0.6 * tol : CLAUSE_END.test(words[j]) ? 0.3 * tol : 0);
        if (score < bestScore) { bestScore = score; best = j; }
      }
      if (best < 0) { // nothing near: the nearest word end after the last cut
        for (let j = last + 1; j < words.length - 1; j++) if (best < 0 || Math.abs(ends[j] - want) < Math.abs(ends[best] - want)) best = j;
      }
      if (best < 0) { cuts.push(last); continue; } // no words left: an empty piece
      cuts.push(best); last = best;
    }
    const out = [];
    let from = 0;
    for (const c of cuts) { out.push(words.slice(from, c + 1).join(" ")); from = Math.max(from, c + 1); }
    out.push(words.slice(from).join(" "));
    return out;
  }
  // Share of the line (0..1) → video ms, through the kept voice's speaking time inside [l.v, l.end].
  function timeMap(l, items) {
    const segs = [];
    for (const it of items || []) {
      const a = Math.max(it.v, l.v), b = Math.min(it.v + (it.ms || 0), l.end);
      if (b > a) segs.push({ a, b });
    }
    segs.sort((x, y) => x.a - y.a);
    const merged = [];
    for (const s of segs) { const m = merged[merged.length - 1]; if (m && s.a <= m.b) m.b = Math.max(m.b, s.b); else merged.push({ ...s }); }
    const total = merged.reduce((a, s) => a + s.b - s.a, 0);
    if (total < 300) return (f) => l.v + f * (l.end - l.v);
    // A page that starts right at a sentence's end starts with the next sentence, not in the silence before it.
    return (f) => {
      let need = f * total;
      for (const s of merged) { const d = s.b - s.a; if (need < d) return s.a + need; need -= d; }
      return merged[merged.length - 1].b;
    };
  }
  // lines [{v, end, text, orig}] (the heard ones), items [{v, ms}] → cues [{startMs, endMs, text (spoken), tr}],
  // sorted, no two at the same start, none running into the next. The last page of a line stays HOLD_MS after
  // the voice ends, as a subtitle stays a moment to be read.
  const HOLD_MS = 1500;
  function cuesOf(lines, items, ranges, cap) {
    const out = [];
    const ls = (lines || []).filter((l) => l && l.text && l.end > l.v && (!ranges || inRanges(ranges, l.v))).sort((a, b) => a.v - b.v);
    for (const l of ls) {
      const ps = pages(l.text, cap || 90);
      if (!ps.length) continue;
      const origs = cutAt(l.orig || "", ps.slice(1).map((p) => p.frac));
      const tm = timeMap(l, items);
      ps.forEach((p, j) => {
        const s = tm(p.frac), e = j + 1 < ps.length ? tm(ps[j + 1].frac) : Math.max(l.end, l.v + 1000) + HOLD_MS;
        out.push({ startMs: Math.round(s), endMs: Math.round(e), text: origs[j] || "", tr: p.text });
      });
    }
    out.sort((a, b) => a.startMs - b.startMs);
    for (let i = 1; i < out.length; i++) if (out[i].startMs <= out[i - 1].startMs) out[i].startMs = out[i - 1].startMs + 1;
    for (let i = 0; i < out.length - 1; i++) out[i].endMs = Math.min(out[i].endMs, out[i + 1].startMs);
    return out.filter((c) => c.endMs > c.startMs);
  }
  // Which kept sentences a finished line spans: those whose voice began between the line's first words
  // (with 2.5 s of slack: the words can trail the voice) and its end. A sentence belongs to one line only (the
  // first to claim it): pieces of one long turn sit back to back, and overlapping spans would make the next
  // piece replace the one before (mergeLines).
  // A long stretch of voice (continuous speech is cut only every 15 s) is spoken over several lines: each line
  // takes the part of it that sounded while its words came, and the next line takes the rest (u.takenTo). Before,
  // the first line took the whole 15 s and the others found nothing and were dropped: the kept voice played with
  // no words on the screen (operator, 2026-12-09: voice kept for 14-73 s, lines only for its last 15 s).
  function spanOf(placed, line) {
    const a = line.firstWall, b = Math.max(line.lastWall || 0, a);
    let v = Infinity, end = -Infinity, base = null;
    for (const u of placed) {
      const uEnd = u.firstWall + u.ms;
      const fresh = !u.claimed && u.firstWall >= a - 2500 && u.firstWall <= b + 500;
      const rest = !!u.claimed && u.takenTo != null && u.takenTo <= b + 500 && uEnd >= a - 2500;
      if (!fresh && !rest) continue;
      const from = fresh ? u.firstWall : u.takenTo;
      const to = uEnd - b > 2500 ? Math.max(b, from + 500) : uEnd; // still sounding well after this line's last word
      u.claimed = true; u.takenTo = to >= uEnd ? null : to;
      v = Math.min(v, u.v + (from - u.firstWall)); end = Math.max(end, u.v + (to - u.firstWall));
      if (base == null) base = u.base;
    }
    if (v === Infinity) return null;
    return { v: Math.round(v), end: Math.round(end), base };
  }
  // Where to cut a growing turn into a kept piece (Google ends a turn only at a pause, and in a talk or a film
  // that can be minutes; a seek used to throw the whole turn away, so a rewind found no words). Cut after the
  // last sentence end of the voice's words that is at least 40 characters behind their end (settled: the
  // model revises only the last words) once 160 characters have gathered; at a clause or word end past 400.
  // The spoken words are cut after as many sentences, or at the same share when they have fewer.
  // → {out, orig}: character counts to take from each, or null (not yet).
  function pieceCut(out, orig) {
    out = String(out || ""); orig = String(orig || "");
    if (out.length < 160) return null;
    const ends = (txt, re) => { const r = []; const m = new RegExp(re.source + "(?=\\s)", "g"); let x; while ((x = m.exec(txt))) r.push(x.index + x[0].length); return r; };
    const SENT = /[.!?\u061f\u3002\u2026]["'\u201d\u00bb)\]]*/, CLAUSE = /[,;:\u060c\u061b\u3001]["'\u201d\u00bb)\]]*/;
    const lim = out.length - 40;
    const s = ends(out, SENT).filter((p) => p >= 120 && p <= lim);
    let p = s.length ? s[s.length - 1] : 0, nSent = 0;
    if (!p && out.length >= 400) {
      const c = ends(out, CLAUSE).filter((q) => q >= 200 && q <= lim);
      p = c.length ? c[c.length - 1] : out.lastIndexOf(" ", lim);
      if (p < 120) p = 0;
    }
    if (!p) return null;
    nSent = ends(out.slice(0, p) + " ", SENT).length;
    const os = ends(orig + " ", SENT);
    let q;
    if (nSent && os.length >= nSent) q = os[nSent - 1];
    else { q = Math.round((p / out.length) * orig.length); const sp = orig.indexOf(" ", q); q = sp < 0 ? orig.length : sp; }
    return { out: p, orig: Math.min(q, orig.length) };
  }
  // A new line replaces kept lines it overlaps (the same speech heard again).
  const mergeLines = (lines, l) => lines.filter((x) => x.end <= l.v || x.v >= l.end).concat(l).sort((a, b) => a.v - b.v);

  g.SV_LIVEVOICE = { pages, cutAt, cuesOf, spanOf, pieceCut, mergeLines, SEEK_JUMP_MS, GAP_MS, COVER_EDGE_MS, SHIFT_MAX_S, predict, ingest, sampleAt, videoAt, cutter, pair, place, mergeRanges, growRange, allRanges, backed, punch, covered, inRanges, due, clampShift, prefix, keyOf, vOfKey, replaced, fragmentOf };
})(globalThis);
