// Simulated player + judge for the no-captions harness: the video plays, no caption file ever comes.
(function () {
  const vid = document.getElementById("vid");
  let clock = 0.5;
  Object.defineProperty(vid, "currentTime", { get: () => clock, set: (v) => { clock = v; } });
  Object.defineProperty(vid, "duration", { get: () => 600 });
  Object.defineProperty(vid, "paused", { get: () => false });
  Object.defineProperty(vid, "ended", { get: () => false });
  setInterval(() => { clock += 0.25; }, 250);
  const mode = window.__mode, live = new URLSearchParams(location.search).has("live");
  const R = (window.__result = { mode, live, seen: [], checks: {} });
  const done = (ok, why) => { R.ok = ok; document.title = (ok ? "PASS " : "FAIL ") + mode + (live ? "+live" : "") + ": " + why; };
  const t0 = Date.now();
  // Every distinct line the status shows, with whether it was in the error colour.
  let last = "";
  const watch = setInterval(() => {
    const o = document.getElementById("copilot-subs"), s = o && o.querySelector(".copilot-subs__status");
    const text = s && s.classList.contains("show") ? s.textContent : "";
    if (text !== last) { last = text; if (text) R.seen.push({ at: Math.round((Date.now() - t0) / 1000), text, red: o.classList.contains("copilot-error") }); }
  }, 100);
  const N = globalThis.SV_NOCAPS;
  setTimeout(() => {
    clearInterval(watch);
    const said = (t) => R.seen.filter((x) => x.text === t);
    R.checks.nothingRed = R.seen.every((x) => !x.red);
    R.checks.oldWordingGone = R.seen.every((x) => !/No subtitles found|Live mode|Turn ON/.test(x.text));
    if (mode === "none") {
      const line = N.line("none", { live });
      R.checks.saidAtOnce = said(line).length >= 1 && said(line)[0].at <= 6;
      R.checks.saidOnce = said(line).length === 1; // the 32 s watchdog must not bring it back
      R.checks.livePointer = live === /Live Translate/.test(line);
    } else {
      const line = N.line(mode === "some" ? "off" : "unknown", { live });
      R.checks.neutralFirst = !!R.seen[0] && /as captions appear/.test(R.seen[0].text);
      R.checks.saidAfterTheWait = said(line).length === 1 && said(line)[0].at >= 25;
    }
    const bad = Object.entries(R.checks).filter(([, v]) => !v).map(([k]) => k);
    done(!bad.length, bad.length ? bad.join(",") : Object.keys(R.checks).join(","));
  }, 40000);
})();
