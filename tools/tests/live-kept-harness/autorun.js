// The live-kept scenario; PASS/FAIL in the title and #out (tools/tests/run-harness.mjs reads both).
(async function () {
  const out = [];
  const check = (name, ok, detail) => out.push({ name, ok: !!ok, detail });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const S = window.__shim, sim = window.sim;
  const row = (k) => document.querySelector('#copilot-subs .copilot-subs__line[data-cs-key="' + k + '"]');
  const txt = (k) => { const r = row(k); return r && r.style.display !== "none" ? r.textContent : ""; };
  const isLive = () => { const o = document.getElementById("copilot-subs"); return !!(o && o.classList.contains("copilot-live")); };
  const cues = [
    { startMs: 10000, endMs: 12000, text: "Hallo Welt.", tr: "سلام دنیا." },
    { startMs: 12000, endMs: 15000, text: "Wie geht es dir heute?", tr: "امروز حالت چطوره؟" },
  ];
  try {
    await sleep(800); // the engine's own start on load (no captions here)
    S.dispatch({ type: "LIVE_STATE", running: true });
    await sleep(300);
    S.dispatch({ type: "LIVE_LINE", original: "Erste Worte", translated: "کلمات اول" });
    await sleep(300);
    check("first viewing: Live's growing line is on screen", isLive() && txt("__live") === "کلمات اول", { live: isLive(), t: txt("__live") });

    sim.seek(10.5);
    S.dispatch({ type: "LIVE_KEPT", covered: true, base: "harness:kept1", target: "fa", cues });
    await sleep(400);
    check("kept part: the subtitle engine shows the kept cue at the video's time", !isLive() && txt("fa") === "سلام دنیا." && txt("__orig") === "Hallo Welt.", { live: isLive(), fa: txt("fa"), orig: txt("__orig") });
    S.dispatch({ type: "LIVE_LINE", original: "spät", translated: "دیر" });
    await sleep(300);
    check("a late word from the live session does not flash over the kept line", txt("fa") === "سلام دنیا.", txt("fa"));
    sim.seek(12.05); await sleep(150);
    const sungA = row("fa") ? row("fa").querySelectorAll(".sung").length : -1;
    sim.seek(14.5); await sleep(150);
    const sungB = row("fa") ? row("fa").querySelectorAll(".sung").length : -1;
    check("karaoke runs on the kept line, by the video's time", sungA === 1 && sungB === 3, { sungA, sungB });

    sim.seek(12.4); await sleep(300);
    check("play on: the next cue at 12 s", txt("fa") === "امروز حالت چطوره؟" && txt("__orig") === "Wie geht es dir heute?", txt("fa"));
    sim.pause(); await sleep(1200);
    check("pause: the line stays", txt("fa") === "امروز حالت چطوره؟", txt("fa"));
    sim.seek(10.2); await sleep(300);
    check("seek back while paused: the kept line of that spot", txt("fa") === "سلام دنیا.", txt("fa"));
    sim.play();

    // The voice nudge: + 1 s = the voice later, so the line later too (one control, popup's Earlier / Later).
    const base = (await S.ask({ type: "GET_CLIP" }) || {}).base;
    await chrome.storage.local.set({ clipOverrides: { [base]: { liveVoiceShift: 1 } } });
    await sleep(300);
    sim.seek(12.5); await sleep(250);
    check("nudge +1 s: at 12.5 s the first line still shows (it moved with the voice)", txt("fa") === "سلام دنیا.", { base, fa: txt("fa") });
    sim.seek(13.3); await sleep(250);
    check("nudge +1 s: the second line from 13 s", txt("fa") === "امروز حالت چطوره؟", txt("fa"));
    await chrome.storage.local.set({ clipOverrides: { [base]: { liveVoiceShift: 0 } } });
    await sleep(300);

    // A line kept later (heard again elsewhere): the engine takes the new list without a restart.
    S.dispatch({ type: "LIVE_KEPT", covered: true, base: "harness:kept1", target: "fa", cues: cues.concat({ startMs: 16000, endMs: 19000, text: "Neu dazu.", tr: "تازه." }) });
    sim.pause(); sim.seek(16.5);
    await sleep(3600); // the engine re-reads its list every 3 s
    sim.play();
    check("a line added while kept shows at its time", txt("fa") === "تازه.", txt("fa"));

    S.dispatch({ type: "LIVE_KEPT", covered: false, base: "harness:kept1", target: "fa", cues: [] });
    await sleep(400);
    S.dispatch({ type: "LIVE_LINE", original: "Weiter", translated: "ادامه" });
    await sleep(400);
    check("leaving the kept part: the growing line is back", isLive() && txt("__live") === "ادامه", { live: isLive(), t: txt("__live") });

    const tr = S.sent.filter((m) => m && m.type === "TRANSLATE").length, put = S.sent.filter((m) => m && m.type === "CACHE_PUT").length;
    check("nothing went to a translator, nothing into the translation cache", tr === 0 && put === 0, { tr, put });
    S.dispatch({ type: "LIVE_STATE", running: false });
    await sleep(300);
  } catch (e) { check("no exception", false, String(e && e.stack || e)); }
  const fails = out.filter((r) => !r.ok);
  document.title = fails.length ? `FAIL ${fails.length}/${out.length}` : `PASS ${out.length}/${out.length}`;
  document.getElementById("out").textContent = out.map((r) => `${r.ok ? "PASS" : "FAIL"}  ${r.name}${r.detail !== undefined ? "  " + JSON.stringify(r.detail) : ""}`).join("\n");
})();
