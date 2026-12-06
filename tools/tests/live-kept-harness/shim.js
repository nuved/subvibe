// chrome.* shim + a fake recorded video for the live-kept harness. Records every message the content script
// sends (TRANSLATE must never be among them while Live's words are the line); __shim.dispatch delivers a
// message to the content script as the background would.
(function () {
  const store = { apiKey: "test-key", enabled: true, translateOn: true, targets: ["fa"], showOriginal: true, karaokeHl: true, storyBoard: false };
  const changed = [], listeners = [], sent = [];
  const getKeys = (keys) => {
    const out = {};
    const list = typeof keys === "string" ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys || store);
    for (const k of list) if (k in store) out[k] = JSON.parse(JSON.stringify(store[k]));
    return out;
  };
  window.chrome = {
    runtime: {
      id: "harness-ext-id", lastError: undefined, getURL: (p) => "/ext/" + p,
      onMessage: { addListener: (fn) => listeners.push(fn) },
      sendMessage: (msg, cb) => {
        sent.push(msg);
        let resp = { ok: true };
        if (msg && msg.type === "KEY_STATUS") resp = { gemini: !!store.geminiKey, openai: !!store.apiKey, anthropic: !!store.anthropicKey }; // the worker answers yes/no, never the key
        if (msg && msg.type === "TRANSLATE") resp = { lines: (msg.cues || []).map((s) => "EN·" + s) };
        else if (msg && msg.type === "CACHE_GET") resp = { track: null };
        const p = new Promise((res) => setTimeout(() => res(resp), 20));
        if (cb) p.then(cb);
        return p;
      },
    },
    storage: {
      onChanged: { addListener: (fn) => changed.push(fn) },
      local: {
        get: (keys) => Promise.resolve(getKeys(keys)),
        set: (obj) => {
          const ch = {};
          for (const k of Object.keys(obj)) { ch[k] = { oldValue: store[k], newValue: JSON.parse(JSON.stringify(obj[k])) }; store[k] = JSON.parse(JSON.stringify(obj[k])); }
          setTimeout(() => changed.forEach((fn) => fn(ch, "local")), 0);
          return Promise.resolve();
        },
      },
    },
  };
  const ask = (msg) => new Promise((res) => { let r; listeners.forEach((fn) => { const x = fn(msg, { id: "harness-ext-id" }, (v) => { r = v; res(v); }); }); setTimeout(() => res(r), 50); });
  window.__shim = { store, sent, dispatch: (msg) => listeners.forEach((fn) => fn(msg, { id: "harness-ext-id" }, () => {})), ask };

  // A recorded video whose clock the run sets: finite duration, currentTime readable.
  const vid = document.getElementById("vid");
  const sim = (window.sim = { t: 1, playing: true, last: performance.now() });
  setInterval(() => { const n = performance.now(); if (sim.playing) sim.t += (n - sim.last) / 1000; sim.last = n; }, 20);
  Object.defineProperty(vid, "duration", { get: () => 600 });
  Object.defineProperty(vid, "currentTime", { get: () => sim.t, set: (x) => { sim.t = x; vid.dispatchEvent(new Event("seeking")); vid.dispatchEvent(new Event("seeked")); } });
  Object.defineProperty(vid, "paused", { get: () => !sim.playing });
  Object.defineProperty(vid, "ended", { get: () => false });
  Object.defineProperty(vid, "readyState", { get: () => 4 });
  sim.seek = (s) => { vid.currentTime = s; };
  sim.pause = () => { sim.playing = false; vid.dispatchEvent(new Event("pause")); };
  sim.play = () => { sim.last = performance.now(); sim.playing = true; vid.dispatchEvent(new Event("play")); };

  (window.__copilotAdapters = window.__copilotAdapters || []).push({
    site: "harness", stream: false,
    matches: () => true,
    getVideoId: () => "kept1",
    getVideoEl: () => vid,
    getPlayerContainer: () => document.getElementById("player"),
    getCaptionTracks: async () => [],
    fetchCues: async () => [],
    onNavigate() {},
  });
})();
