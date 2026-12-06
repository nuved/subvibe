// chrome stub + YouTube-shaped adapter for the vocab click-to-save harness.
(function () {
  const NOPOOL = new URLSearchParams(location.search).get("nopool"); // clip's language isn't the one being learned → empty pool
  const SPLIT = new URLSearchParams(location.search).get("split");   // a sentence split across two cues (buildGroups breaks it)
  const RUNAWAY = new URLSearchParams(location.search).get("runaway"); // many cues, NO sentence punctuation (slow-German ASR)
  const settings = {
    apiKey: "test-key", enabled: true, targets: ["en"], showOriginal: true, hideNative: true, karaokeHl: true,
    karaokeStyle: new URLSearchParams(location.search).get("hl") || "classic",
    translationProvider: "openai", apiKey: "sk-test", debugHud: false,
    position: "bottom", size: "md", stylePreset: "classic", styleCustom: {}, syncOffset: 0,
  };
  // 10-cue German WebVTT "file" the FETCH_SUBS stub serves. Sentence 1 is the
  // click target; the words are plain single-space tokens so lineUnits() builds
  // karaoke spans from estimated timings.
  const LINES = [
    "Der Hund läuft schnell über die Straße.",
    "Ich habe das gestern nicht gewusst.",
    "Wir gehen jetzt nach Hause zurück.",
    "Das Wetter ist heute wirklich schön.",
    "Sie liest jeden Abend ein Buch.",
    "Der Zug kommt gleich am Bahnhof an.",
    "Kannst du mir bitte kurz helfen?",
    "Morgen fahren wir in die Berge.",
    "Das Essen schmeckt mir sehr gut.",
    "Er arbeitet seit Jahren in Berlin.",
  ];
  let vtt = "WEBVTT\n\n";
  LINES.forEach((l, i) => {
    const s = i * 8, e = s + 7.8; // long cues: cue 0 must still be on screen when the driver clicks at ~5s
    const ts = (t) => "00:" + String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(Math.floor(t % 60)).padStart(2, "0") + "." + String(Math.round((t % 1) * 1000)).padStart(3, "0");
    vtt += (i + 1) + "\n" + ts(s) + " --> " + ts(e) + "\n" + l + "\n\n";
  });
  // Split mode: ONE sentence across two cues with a >1.4s gap so buildGroups
  // cuts them into SEPARATE groups — cue.grp.orig would miss "nach Hause kommt".
  if (SPLIT) vtt = "WEBVTT\n\n1\n00:00:00.000 --> 00:00:10.000\nIch wünsche mir dass er\n\n2\n00:00:12.000 --> 00:00:18.000\nnach Hause kommt.\n\n";
  // Runaway mode: 10 cues, NONE ending in sentence punctuation. An unbounded
  // sentence walk would swallow all of them (the ENDE marker in the last cue);
  // the bounded walk must not reach it.
  if (RUNAWAY) {
    const RL = ["ANFANG das ist ein sehr langer deutscher satz", "der einfach immer weiter geht ohne jedes", "satzzeichen und trotzdem noch weiter laeuft", "und weiter und weiter erzaehlt ohne pause", "hier kommt noch ein teil und noch einer", "dann folgt wieder mehr text ohne pause", "immer weiter geht dieser lange monolog", "fast schon unendlich lang wirkt der satz", "gleich sind wir am schluss angekommen", "und hier steht das allerletzte wort ENDE"];
    vtt = "WEBVTT\n\n";
    RL.forEach((l, i) => { const s = i * 10, e = s + 9; const ts = (t) => "00:" + String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(Math.floor(t % 60)).padStart(2, "0") + ".000"; vtt += (i + 1) + "\n" + ts(s) + " --> " + ts(e) + "\n" + l + "\n\n"; });
  }
  window.__vocabMsgs = []; // every VOCAB_ADD the content script sends
  window.chrome = {
    runtime: {
      id: "harness", lastError: undefined, getURL: (p) => "/" + p,
      onMessage: { addListener() {} },
      sendMessage: (msg, cb) => {
        let r = { ok: true };
        if (msg && msg.type === "KEY_STATUS") r = { gemini: !!settings.geminiKey, openai: !!settings.apiKey, anthropic: !!settings.anthropicKey }; // the worker answers yes/no, never the key
        if (msg && msg.type === "FETCH_SUBS") r = { ok: true, status: 200, text: vtt };
        else if (msg && msg.type === "CACHE_GET") r = { track: null };
        else if (msg && msg.type === "TRANSLATE") r = { lines: (msg.cues || []).map((s) => "EN·" + s) };
        else if (msg && msg.type === "VOCAB_ADD") { window.__vocabMsgs.push(msg); r = { ok: true, key: "de:x", card: {} }; }
        else if (msg && msg.type === "VOCAB_WORD_ENRICH") { window.__enrichS = msg.s; r = { ok: true, e: { meaning: "خیابان", cefr: "A1", pos: "noun" }, g: window.__svGramList ? JSON.stringify(["این جمله زمان حال ساده است و «Der Hund» فاعل است."]) : "زمان حال ساده" }; }
        else if (msg && msg.type === "VOCAB_EXPLAIN") { window.__explainS = msg.s; r = { ok: true, tr: "این یک جملهٔ آزمایشی است.", g: "زمان حال ساده؛ فاعل، فعل و مفعول.", words: [{ w: "Hund", m: "سگ" }, { w: "Straße", m: "خیابان" }] }; }
        else if (msg && msg.type === "VOCAB_CLIP_WORDS") r = (NOPOOL || SPLIT || RUNAWAY) ? { words: [], reason: "other-lang", lang: "de" } : { enriched: true, lang: "de", title: "t", dim: ["die"], words: [
          { w: "Hund", n: 1, sentence: "", st: "", meaning: "سگ" },              // enriched → tooltip shows the meaning
          { w: "Straße", n: 1, sentence: "", st: "" },                           // pool word without meaning → hinted, honest tooltip
          { w: "schnell", n: 2, sentence: "", st: "", cefr: "B1", meaning: "سریع" } ] }; // leveled → CEFR-colored underline
        if (cb) setTimeout(() => cb(r), 20);
      },
    },
    storage: {
      onChanged: { addListener() {} },
      local: {
        get: async (keys) => { const out = {}; const list = typeof keys === "string" ? [keys] : Array.isArray(keys) ? keys : Object.keys(settings); for (const k of list) if (k in settings) out[k] = settings[k]; return out; },
        set: async (o) => Object.assign(settings, o),
      },
    },
  };
  const adapter = {
    site: "youtube",
    matches: () => true,
    getVideoId: () => "vid123",
    getVideoEl: () => document.getElementById("vid"),
    getPlayerContainer: () => document.getElementById("player"),
    async getCaptionTracks() { return []; },
    async fetchCues() { return []; },
    readNativeText() { return ""; }, // scrape idles empty; the SUBS_URL file then upgrades to cuelist — the proven adopt flow
    onNavigate() {},
  };
  (window.__copilotAdapters = window.__copilotAdapters || []).push(adapter);
})();
