// Simulated player + judge for the store edition harness (player part as in board-harness/driver.js).
(function () {
  const vid = document.getElementById("vid");
  let clock = 0.5, playing = true;
  Object.defineProperty(vid, "currentTime", { get: () => clock, set: (v) => { clock = v; } });
  Object.defineProperty(vid, "duration", { get: () => 600 });
  Object.defineProperty(vid, "paused", { get: () => !playing });
  Object.defineProperty(vid, "ended", { get: () => false });
  vid.pause = () => { playing = false; };
  vid.play = () => { playing = true; return Promise.resolve(); };
  setInterval(() => { if (playing) clock += 0.25; }, 250);
  const URL_ = "https://www.youtube.com/api/timedtext?v=vid123&pot=abc&lang=en&fmt=json3";
  setTimeout(() => window.postMessage({ __copilotSubs: true, type: "SUBS_URL", url: URL_ }, "*"), 800);
  setInterval(() => window.postMessage({ __copilotSubs: true, type: "SUBS_URL", url: URL_ }, "*"), 1500);
  const until = (fn, ms) => new Promise((res, rej) => { const t0 = Date.now(); const id = setInterval(() => { let v; try { v = fn(); } catch (e) { v = null; } if (v) { clearInterval(id); res(v); } else if (Date.now() - t0 > ms) { clearInterval(id); rej(new Error("timeout")); } }, 100); });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const R = (window.__result = { edition: window.__edition, checks: {} });
  const done = (ok, why) => { R.ok = ok; document.title = (ok ? "PASS " : "FAIL ") + R.edition + ": " + why; };
  (async () => {
    try {
      const store = R.edition === "store";
      // A translated line on the video: the one thing both editions must do.
      const line = await until(() => { const o = document.getElementById("copilot-subs"); return o && /EN·/.test(o.textContent) ? o : null; }, 25000);
      R.checks.translatedOnVideo = !!line;
      // Live's question to the page (background liveNote): the title and a sample of the caption lines.
      const lc = await new Promise((res) => { let got = null; for (const fn of window.__listeners || []) fn({ type: "GET_LIVE_CONTEXT" }, {}, (r) => { got = got || r; }); res(got); });
      R.liveContext = lc && { base: lc.base, title: lc.title, n: lc.lines.length, first: lc.lines[0] };
      R.checks.liveContext = !!(lc && lc.base && typeof lc.title === "string" && lc.lines.length >= 3 && lc.lines.every((l) => typeof l === "string" && l && l.length <= 160));
      await sleep(5000); // time for a board, a tip or a word-pool request to show up if anything still starts one
      const types = window.__types.slice(); R.types = [...new Set(types)];
      const board = !!document.getElementById("sv-board"), hint = !!document.querySelector("#copilot-subs .copilot-subs__hint");
      const askedPool = types.includes("VOCAB_CLIP_WORDS"), explained = types.includes("VOCAB_EXPLAIN") || types.includes("TIPS_CACHED");
      if (store) {
        R.checks.noBoard = !board; R.checks.noHintButton = !hint; R.checks.noWordPoolRequest = !askedPool; R.checks.noTipRequest = !explained;
        // A click on a spoken word neither pauses the video nor opens a card.
        clock = 0.8; await sleep(700);
        const w = await until(() => document.querySelector('#copilot-subs .copilot-subs__line[data-cs-key="__orig"] .copilot-subs__w'), 8000).catch(() => null);
        R.checks.wordFound = !!w;
        if (w) { const r = w.getBoundingClientRect(); const o = { bubbles: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }; w.dispatchEvent(new PointerEvent("pointerdown", o)); w.dispatchEvent(new MouseEvent("click", o)); await sleep(600); }
        R.checks.wordClickDoesNothing = playing && !document.querySelector("#copilot-subs .copilot-subs__wtip.show, #copilot-subs .wt-card.show") && !window.__types.includes("VOCAB_WORD_ENRICH");
      } else {
        // Control: the same page with the full edition has the extras, so the checks above can fail.
        R.checks.boardThere = board; R.checks.hintButtonThere = hint; R.checks.wordPoolRequested = askedPool;
      }
      const bad = Object.entries(R.checks).filter(([, v]) => !v).map(([k]) => k);
      done(!bad.length, bad.length ? bad.join(",") : Object.keys(R.checks).join(","));
    } catch (e) { R.error = String(e && e.stack || e); done(false, "error " + e.message); }
  })();
})();
