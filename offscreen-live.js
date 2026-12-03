// Offscreen document: LIVE TRANSLATE (experimental).
//
// One WebSocket session to Gemini's Live translate model: the chosen input
// device (e.g. BlackHole = system audio) streams up as 16kHz PCM16; translated
// SPEECH streams back as 24kHz PCM16 and plays here; the model's input/output
// transcriptions stream back as text and are forwarded so the content script
// can show them as overlay lines. Session-based by design — the free tier
// caps tokens/minute (realtime audio ≈ 4-5K/min vs a 20K budget), never
// request counts, which is exactly why this runs where the TTS dub stalls.
//
// Only ever runs after an explicit user click (background forwards LIVE_START).

const LIVE_WS_BASE = "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent";

let lvStream = null, lvWs = null, lvCtxIn = null, lvSrc = null, lvProc = null, lvCtxPass = null;
let lvCtxOut = null, lvCursor = 0, lvScheduled = [];
let lvRunning = false, lvStarting = false, lvClosing = false, lvRetries = 0;
let lvTurn = { orig: "", out: "" }, lvFlushT = 0, lvPartialT = 0;
let lvChanMode = { orig: null, out: null }; // per-channel stream shape: null=unknown, "cum"=cumulative snapshots
let lvDbgN = 0; // raw-chunk forensics counter (see the onmessage debug log)
let lvStats = null, lvStatsT = 0; // popup-visible flow counters — no console spelunking
let lvLastActivityAt = 0;         // ts of the last heard/spoken audio — idle = now − this
const LV_IDLE_MS = 5 * 60 * 1000; // auto-stop after 5 min with nothing heard/spoken (video ended/paused)
let lvChunksN = 0, lvIntsN = 0;   // audio chunks scheduled / server "interrupted" signals — playback forensics
let lvIsTranslate = false;        // translate models have their own setup contract (translationConfig, no text)
let lvRenewT = 0, lvRenewing = false; // GoAway-scheduled session renewal — close cleanly BEFORE Google's cutoff, reconnect silently
let lvCfg = null; // {deviceId, target, model, key, sysAsContent}
// Sync (store review 2026-10-01: the voice lags the video and there was no way to line it up). The translate
// model runs ~3 s behind by design, so the ORIGINAL we play under the voice is delayed to match it.
// lvSync: "auto" (the measured lag), "off", or seconds. Lag = speech onset in the tab → first voiced output heard.
let lvSync = "auto", lvDelay = null, lvLagMs = 0;
const lvLag = { quietSince: 0, onsetAt: 0, samples: [] };
const lvSyncSecs = () => (lvSync === "off" ? 0 : lvSync === "auto" ? lvLagMs / 1000 : Math.max(0, Math.min(5, +lvSync || 0)));
function applyLiveSync() { if (lvDelay && lvCtxPass) lvDelay.delayTime.setTargetAtTime(lvSyncSecs(), lvCtxPass.currentTime, 0.4); }

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg) return;
  if (msg.type === "LIVE_PING") { sendResponse({ pong: true }); return; } // readiness handshake — see background LIVE_START
  if (msg.type === "LIVE_START") liveStart(msg);
  else if (msg.type === "LIVE_SYNC") { lvSync = String(msg.sync || "auto"); applyLiveSync(); }
  else if (msg.type === "LIVE_STOP") liveStop("stopped");
  else if (msg.type === "LIVE_RENOTE") {
    // The tab moved on to another video. The note is about the old one and Google takes a note
    // only when a session opens, so the session is renewed with the new note, the way a GoAway
    // renews it: the capture goes on and the gap is one handshake.
    if (!lvRunning || !lvCfg || !lvWs || String(msg.instruction || "") === String(lvCfg.instruction || "")) return;
    lvCfg.instruction = String(msg.instruction || "");
    lvRenewing = true;
    try { lvWs.close(1000, "new video"); } catch {}
  }
});

const lvState = (running, error, stage) => chrome.runtime.sendMessage({ type: "LIVE_STATE", running, error: error || null, stage: stage || null, stats: lvStats && running ? { secs: Math.round((Date.now() - lvStats.t0) / 1000), upSecs: Math.round(lvStats.upSamples / 16000), heard: lvStats.textIn, spoke: lvStats.textOut, voiceSecs: Math.round(lvStats.voiceMs / 1000), loudSecs: Math.round(lvStats.loudMs / 1000), heardTail: lvStats.heardTail, chunks: lvChunksN, ints: lvIntsN, ctx: lvCtxOut ? lvCtxOut.state : "—", tgt: lvCfg ? lvCfg.targetCode : "?", idleSecs: lvLastActivityAt ? Math.round((Date.now() - lvLastActivityAt) / 1000) : 0, lagMs: lvLagMs, syncMs: lvDelay ? Math.round(lvSyncSecs() * 1000) : null } : null });

// 2s heartbeat: report flow counters to the popup AND self-terminate after
// LV_IDLE_MS with no heard/spoken audio. Runs entirely in the offscreen page
// that owns the session — no tab-lifecycle listeners, so it can't race startup.
function lvHeartbeat() {
  if (lvRunning && lvLastActivityAt && Date.now() - lvLastActivityAt >= LV_IDLE_MS) {
    liveStop("idle");
    return;
  }
  lvState(true);
}

async function liveStart(msg) {
  // lvRunning only latches AFTER capture succeeds — without lvStarting, two
  // deliveries in flight both passed this gate and raced for the same stream.
  if (lvRunning || lvStarting) return;
  lvStarting = true;
  lvState(true, null, "Capture page ready…"); // proves LIVE_START arrived
  const geminiKey = msg.key || (await chrome.storage.local.get("geminiKey")).geminiKey;
  if (!geminiKey) { lvStarting = false; lvState(false, "No Gemini API key saved — add it in the popup's API keys."); return; }
  // Gemini 4 Live Translate by default; ids SubVibe stored before (3.5 preview, and the
  // suffixless 3.5 id Google rejects at setup) move up to it. shared/livemodel.js.
  const model = SV_LIVEMODEL.resolve(msg.model);
  lvIsTranslate = SV_LIVEMODEL.isTranslate(model);
  lvChunksN = 0; lvIntsN = 0;
  lvCfg = { deviceId: msg.deviceId, target: msg.target || "English", targetCode: msg.targetCode || "en", model, key: geminiKey, sysAsContent: false,
    // What the video is and which names and terms to keep (built by the background, shared/livemodel.js).
    instruction: String(msg.instruction || "").slice(0, 2000),
    // Passthrough only applies to tab capture (Chrome mutes a captured tab
    // until someone routes it back out); a mic passthrough would just echo.
    passVol: msg.streamId && typeof msg.origVol === "number" ? msg.origVol : 0 };
  lvSync = String(msg.sync || "auto"); lvLagMs = 0; lvLag.samples = []; lvLag.onsetAt = 0; lvLag.quietSince = 0;

  // The finest-grain breadcrumb: if the popup freezes on THIS line, the raced
  // getUserMedia below is the stall — and its 8s timeout names it.
  lvState(true, null, msg.streamId ? "Opening tab audio…" : "Opening microphone…");
  try {
    if (msg.streamId) {
      // Default path: the tab's own audio, handed over by the popup's
      // tabCapture.getMediaStreamId — no microphone, no permission prompt.
      // Same 8s race as the device path: a hung consume must NAME itself.
      lvStream = await Promise.race([
        navigator.mediaDevices.getUserMedia({
          audio: { mandatory: { chromeMediaSource: "tab", chromeMediaSourceId: msg.streamId } },
        }),
        new Promise((_, rej) => setTimeout(() => rej(new Error("tab stream didn't open in 8s — the browser may block tab capture")), 8000)),
      ]);
    } else {
      // Explicit input device (mic / BlackHole). This document is invisible, so
      // an ungranted mic request has nowhere to prompt and can sit PENDING
      // forever (the operator's eternal "Connecting…"). The popup pre-authorizes
      // before LIVE_START, but never trust that: an 8s race turns a silent hang
      // into a named, popup-visible failure.
      lvStream = await Promise.race([
        navigator.mediaDevices.getUserMedia({
          audio: lvCfg.deviceId ? { deviceId: { exact: lvCfg.deviceId } } : true,
        }),
        new Promise((_, rej) => setTimeout(() => rej(new Error("microphone permission pending — allow the mic for the extension, then Start again")), 8000)),
      ]);
    }
  } catch (e) { lvStarting = false; lvState(false, "capture: " + (e.message || e)); return; }
  lvState(true, null, (msg.streamId ? "Tab audio OK" : "Mic OK") + " — connecting to Google… (→ " + lvCfg.targetCode + ")");

  lvStarting = false;
  lvRunning = true; lvClosing = false; lvRetries = 0;
  lvTurn = { orig: "", out: "" };
  lvChanMode = { orig: null, out: null }; // re-learn the stream shape per session
  connectLive();
}

function connectLive() {
  try {
    lvWs = new WebSocket(LIVE_WS_BASE + "?key=" + encodeURIComponent(lvCfg.key));
  } catch (e) { lvState(false, "ws: " + (e.message || e)); liveStop(); return; }

  // Handshake watchdog: no setupComplete AND no server error within 12s means
  // the socket is black-holed (shields/VPN/firewall swallowing
  // generativelanguage.googleapis.com) — name it instead of hanging forever.
  const ws = lvWs;
  let setupSeen = false;
  const watchdog = setTimeout(() => {
    if (ws !== lvWs || setupSeen || !lvRunning) return;
    lvState(false, "no reply from Google in 12s — something is blocking generativelanguage.googleapis.com (shields / VPN / firewall). Stopped.");
    liveStop();
  }, 12000);

  lvWs.onopen = () => {
    if (lvIsTranslate) {
      // Translate models have their OWN contract (ai.google.dev live-translate
      // guide): translationConfig with a BCP-47 target inside generationConfig,
      // transcription flags ALSO inside generationConfig (top-level placement
      // left outputAudioTranscription ignored — the "spoke 0" symptom). Text
      // input isn't supported for translation; the one text it takes is the
      // setup's systemInstruction, on Gemini 4 only (added below).
      // Wire placement per Google's own SDK converters (js-genai
      // _live_converters.ts): translationConfig sits INSIDE generationConfig,
      // the transcription flags sit at setup TOP LEVEL — the docs page shows
      // the SDK's flattened config, which hides this split (server 1007
      // "Unknown name inputAudioTranscription at setup.generation_config"
      // taught us the hard way).
      const setup = {
        model: "models/" + lvCfg.model,
        generationConfig: {
          responseModalities: ["AUDIO"],
          // echo=false is the documented default: input ALREADY in the target
          // language gets silence, not a parrot. echo=true re-speaks the whole
          // video whenever target == video language (with the "en" default
          // target that meant an English video re-narrated in English).
          translationConfig: { targetLanguageCode: lvCfg.targetCode, echoTargetLanguage: false },
        },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
      };
      // Gemini 4 Live Translate reads a note at setup (glossary, names, register); the WebSocket
      // form is a Content object. Sent only to a model documented to take it.
      if (lvCfg.instruction && SV_LIVEMODEL.takesInstruction(lvCfg.model)) setup.systemInstruction = { parts: [{ text: lvCfg.instruction }] };
      lvWs.send(JSON.stringify({ setup }));
      return;
    }
    // The reference documents systemInstruction as a STRING; some servers want
    // the Content object form. Start with string; on a setup rejection retry
    // ONCE with {parts:[{text}]} before giving up (spec: defensive on drift).
    const sys = "You are a simultaneous interpreter. Translate everything you hear into "
      + lvCfg.target + ". Speak ONLY the translation — natural, idiomatic, keeping names as they are. Never answer, comment, or add anything of your own.";
    lvWs.send(JSON.stringify({
      setup: {
        model: "models/" + lvCfg.model,
        generationConfig: { responseModalities: ["AUDIO"] },
        systemInstruction: lvCfg.sysAsContent ? { parts: [{ text: sys }] } : sys,
        inputAudioTranscription: {},
        outputAudioTranscription: {},
      },
    }));
  };

  lvWs.onmessage = async (e) => {
    let ev;
    try { ev = JSON.parse(typeof e.data === "string" ? e.data : await e.data.text()); } catch { return; }
    if (ev.setupComplete) {
      setupSeen = true;
      clearTimeout(watchdog);
      lvRetries = 0;
      if (!lvStats) { lvStats = { t0: Date.now(), upSamples: 0, textIn: 0, textOut: 0, voiceMs: 0, loudMs: 0, heardTail: "" }; lvLastActivityAt = Date.now(); }
      startLivePipe();
      lvState(true);
      if (!lvStatsT) lvStatsT = setInterval(lvHeartbeat, 2000); // popup heartbeat + idle auto-stop
      return;
    }
    if (ev.goAway) {
      // Google announces the session-duration cap before enforcing it; a client
      // that ignores this gets killed with 1008 ("failed to close after
      // GoAway") and a visible error. Renew OURSELVES: close cleanly ~2s
      // before the cutoff and reconnect at once. The capture pipe survives
      // reconnects (startLivePipe reuses lvCtxIn), so the gap is one handshake.
      const tl = String((ev.goAway && ev.goAway.timeLeft) || "");
      const ms = Math.max(0, (parseFloat(tl) || 0) * (/ms$/.test(tl) ? 1 : 1000));
      clearTimeout(lvRenewT);
      lvRenewT = setTimeout(() => {
        if (!lvRunning || ws !== lvWs) return;
        lvRenewing = true;
        try { lvWs.close(1000, "session renewal"); } catch {}
      }, Math.max(0, ms - 2000));
      return;
    }
    if (ev.error) {
      const m = JSON.stringify(ev.error).slice(0, 220);
      // One-shot fallback for the systemInstruction shape (see onopen).
      if (!lvCfg.sysAsContent && /systemInstruction|system_instruction|Invalid value/i.test(m)) {
        lvCfg.sysAsContent = true;
        try { lvWs.close(); } catch {}
        return; // onclose reconnects with the Content form
      }
      lvState(lvRunning, "api: " + m);
      return;
    }
    const sc = ev.serverContent;
    if (!sc) return;
    if (sc.interrupted) {
      lvIntsN++;
      // Turn-based models: barge-in makes the scheduled audio stale — drop it.
      // Translate models are CONTINUOUS ("translates as the speaker talks
      // without waiting for turns") — a video never stops talking, so honoring
      // interrupted here deleted every scheduled chunk: 25s of voice counted,
      // zero heard. Ignore it for translate models.
      if (!lvIsTranslate) { clearLiveAudio(); lvTurn = { orig: "", out: "" }; }
    }
    const parts = (sc.modelTurn && sc.modelTurn.parts) || [];
    for (const p of parts) {
      const d = p.inlineData;
      // Google's guide gives the output format (PCM16, 24 kHz) but no mimeType for it: a part that
      // carries data with no type, or any audio type, is the voice. scheduleLiveAudio defaults to 24 kHz.
      if (d && d.data && (!d.mimeType || /^audio\//.test(d.mimeType))) scheduleLiveAudio(d.data, d.mimeType);
    }
    // Forensics for stream-shape bugs: the first 40 raw transcript chunks land in
    // the offscreen console (chrome://extensions → SubVibe → Inspect views:
    // offscreen.html) — paste them if the on-screen text ever stutters again.
    if ((sc.inputTranscription || sc.outputTranscription) && lvDbgN < 40) {
      lvDbgN++;
      console.debug("[SubVibe live raw]", JSON.stringify({ in: sc.inputTranscription && sc.inputTranscription.text, out: sc.outputTranscription && sc.outputTranscription.text, turnComplete: !!sc.turnComplete }));
    }
    if (sc.inputTranscription && sc.inputTranscription.text) { lvTurn.orig = mergeStreamText("orig", lvTurn.orig, sc.inputTranscription.text); if (lvStats) { lvStats.textIn++; lvStats.heardTail = (lvStats.heardTail + " " + sc.inputTranscription.text).slice(-320); } lvLastActivityAt = Date.now(); }
    if (sc.outputTranscription && sc.outputTranscription.text) { lvTurn.out = mergeStreamText("out", lvTurn.out, sc.outputTranscription.text); if (lvStats) lvStats.textOut++; lvLastActivityAt = Date.now(); }
    if (sc.turnComplete) flushLiveText();
    else if (lvTurn.orig || lvTurn.out) {
      // Smooth caption cadence: show the growing line at most twice a second
      // (partial), and finalize on turnComplete or 2.5s of silence.
      if (!lvPartialT) lvPartialT = setTimeout(() => { lvPartialT = 0; sendLiveText(false); }, 500);
      clearTimeout(lvFlushT); lvFlushT = setTimeout(flushLiveText, 2500);
    }
  };

  lvWs.onclose = (e) => {
    clearTimeout(watchdog);
    if (lvClosing) return;
    if (!lvRunning) return;
    if (lvRenewing) {
      // Planned renewal (GoAway) — not a failure: no error banner, no backoff,
      // no retry counting. Reconnect immediately; setupComplete clears the note.
      lvRenewing = false;
      lvState(true, null, "renewing session…");
      connectLive();
      return;
    }
    // The server's close code + reason IS the diagnosis (Gemini names bad
    // model ids and rejected payloads in the close reason) — show it, never
    // swallow it. 1006 = the connection never opened / was refused (key,
    // network, shields).
    const why = "code " + ((e && e.code) || "?") + (e && e.reason ? " — " + String(e.reason).slice(0, 180) : "");
    // A close BEFORE any setupComplete usually means the setup itself was
    // rejected. Attempt 1 retries with the Content-object systemInstruction
    // shape; after that, STOP EARLY and hand over the server's own words —
    // endless reconnects with a doomed setup only hide the cause.
    if (!lvStats) {
      // A key or region that Gemini 4 Live Translate isn't open to yet gets the 3.5 preview,
      // once, before anything is called a failure. A bad key fails there too and is named below.
      // A close with no word from Google (1006: network, shields) first retries the same model.
      const heard = (e && e.code && e.code !== 1006) || lvRetries >= 1;
      // First suspect: the note. A setup refused with one is tried again without it, same model.
      // (A close that names the key, billing, quota or an unknown model is not about the note.)
      if (heard && lvCfg.instruction && SV_LIVEMODEL.takesInstruction(lvCfg.model) && !/api.?key|permission|billing|quota|is not found/i.test(String((e && e.reason) || ""))) {
        lvCfg.instruction = "";
        try { const p = chrome.runtime.sendMessage({ type: "LIVE_NOTE_DROPPED" }); if (p && p.catch) p.catch(() => {}); } catch (e) {}
        lvState(true, null, "Google didn't take the note about the video (" + why + "): starting without it…");
        setTimeout(() => { if (lvRunning) connectLive(); }, 300);
        return;
      }
      const older = SV_LIVEMODEL.fallbackOf(lvCfg.model);
      if (older && heard) {
        lvCfg.model = older;
        lvState(true, null, "Gemini 4 Live Translate didn't open (" + why + "): trying 3.5…");
        setTimeout(() => { if (lvRunning) connectLive(); }, 300);
        return;
      }
      if (!lvCfg.sysAsContent) lvCfg.sysAsContent = true;
      else if (lvRetries >= 2) { lvState(false, "Google closed the session during setup (" + why + "). Likely the model id or the API key. Stopped."); liveStop(); return; }
    }
    // Unexpected close (network blip, session cap, or the sysAsContent retry):
    // fresh session with backoff — context is lost, acceptable for live speech.
    const delay = [1000, 2000, 5000][Math.min(lvRetries, 2)];
    lvRetries++;
    if (lvRetries > 6) { lvState(false, "connection keeps dropping — stopped. Last close: " + why); liveStop(); return; }
    lvState(true, "reconnecting… (" + why + ")");
    setTimeout(() => { if (lvRunning) connectLive(); }, delay);
  };
  lvWs.onerror = () => {}; // onclose carries the retry; error alone is noise
}

// Input side: 16kHz mono PCM16 (Gemini Live input format).
function startLivePipe() {
  if (lvCtxIn) return; // reconnects reuse the running pipe
  if (lvCfg.passVol > 0 && !lvCtxPass) {
    // Keep the captured tab audible under the translation — at NATIVE sample
    // rate (a separate context), not the 16kHz upload rate, so the original
    // keeps its full quality.
    lvCtxPass = new AudioContext();
    if (lvCtxPass.state === "suspended") lvCtxPass.resume().catch(() => {});
    const pSrc = lvCtxPass.createMediaStreamSource(lvStream);
    const pGain = lvCtxPass.createGain();
    pGain.gain.value = lvCfg.passVol;
    lvDelay = lvCtxPass.createDelay(6); // the original waits for the voice (Sync)
    lvDelay.delayTime.value = lvSyncSecs();
    pSrc.connect(lvDelay);
    lvDelay.connect(pGain);
    pGain.connect(lvCtxPass.destination);
  }
  lvCtxIn = new AudioContext({ sampleRate: 16000 });
  lvSrc = lvCtxIn.createMediaStreamSource(lvStream);
  const mute = lvCtxIn.createGain();
  mute.gain.value = 0;
  // One block of 16 kHz float samples → PCM16 → the socket.
  const sendPcm = (f32) => {
    if (!lvWs || lvWs.readyState !== WebSocket.OPEN) return;
    const i16 = new Int16Array(f32.length);
    for (let i = 0; i < f32.length; i++) {
      const s = Math.max(-1, Math.min(1, f32[i]));
      i16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    if (lvStats) lvStats.upSamples += i16.length;
    // Speech onset after ≥0.7 s of quiet starts one lag measurement (see scheduleLiveAudio).
    let e = 0; for (let i = 0; i < f32.length; i += 4) e += f32[i] * f32[i];
    const loud = Math.sqrt(e / Math.max(1, f32.length / 4)) > 0.02, now = performance.now();
    if (!loud) { if (!lvLag.quietSince) lvLag.quietSince = now; }
    else { if (lvLag.quietSince && now - lvLag.quietSince > 700 && !lvLag.onsetAt) lvLag.onsetAt = now; lvLag.quietSince = 0; }
    lvWs.send(JSON.stringify({ realtimeInput: { audio: { mimeType: "audio/pcm;rate=16000", data: pcmToBase64(i16) } } }));
  };
  const wire = (node) => { lvProc = node; lvSrc.connect(lvProc); lvProc.connect(mute); mute.connect(lvCtxIn.destination); };
  // The deprecated ScriptProcessorNode only when a worklet can't be had (Chrome lists the
  // deprecation on the extension's Errors page, so the worklet is the normal road).
  const legacy = () => { if (!lvCtxIn || lvProc) return; const sp = lvCtxIn.createScriptProcessor(2048, 1, 1); sp.onaudioprocess = (e) => sendPcm(e.inputBuffer.getChannelData(0)); wire(sp); };
  const ctx = lvCtxIn;
  if (ctx.audioWorklet && typeof AudioWorkletNode === "function") {
    ctx.audioWorklet.addModule(chrome.runtime.getURL("offscreen-live-worklet.js"))
      .then(() => { if (lvCtxIn !== ctx || lvProc) return; const node = new AudioWorkletNode(ctx, "sv-live-pcm", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] }); node.port.onmessage = (e) => sendPcm(e.data); wire(node); })
      .catch(() => { if (lvCtxIn === ctx) legacy(); });
  } else legacy();
}

// Output side: sequential scheduling of 24kHz PCM16 chunks.
function scheduleLiveAudio(b64, mime) {
  if (!lvCtxOut) {
    lvCtxOut = new AudioContext({ sampleRate: 24000 });
    lvCursor = 0;
    // Belt and braces: a suspended context schedules silently forever.
    if (lvCtxOut.state === "suspended") lvCtxOut.resume().catch(() => {});
  }
  const rate = +((/rate=(\d+)/.exec(mime || "") || [])[1] || 24000);
  const bytes = atob(b64);
  const n = bytes.length >> 1;
  if (!n) return;
  // NOTE: do NOT reset the idle timer here. The model keeps emitting audio chunks
  // even after it stops translating (heard/spoke freeze), so resetting on audio
  // pinned idle at 0 forever — counter stuck, stale session never stopped. Idle
  // resets ONLY on heard/spoke (real transcription activity).
  const buf = lvCtxOut.createBuffer(1, Math.max(1, Math.round(n * lvCtxOut.sampleRate / rate)), lvCtxOut.sampleRate);
  // Fill via an intermediate Float32 at the SOURCE rate, then let the buffer's
  // simple nearest-sample copy handle the (usually 1:1) rate difference.
  const f = buf.getChannelData(0);
  for (let i = 0; i < buf.length; i++) {
    const si = Math.min(n - 1, Math.round(i * rate / lvCtxOut.sampleRate));
    const lo = bytes.charCodeAt(si * 2), hi = bytes.charCodeAt(si * 2 + 1);
    let v = (hi << 8) | lo;
    if (v >= 0x8000) v -= 0x10000;
    f[i] = v / 0x8000;
  }
  const src = lvCtxOut.createBufferSource();
  src.buffer = buf;
  src.connect(lvCtxOut.destination);
  const at = Math.max(lvCtxOut.currentTime, lvCursor);
  src.start(at);
  // The first VOICED chunk after a speech onset closes the measurement: onset → when it is heard.
  if (lvLag.onsetAt) {
    let e = 0; for (let i = 0; i < f.length; i += 8) e += f[i] * f[i];
    if (Math.sqrt(e / Math.max(1, f.length / 8)) > 0.02) {
      const ms = performance.now() - lvLag.onsetAt + (at - lvCtxOut.currentTime) * 1000;
      lvLag.onsetAt = 0;
      if (ms > 300 && ms < 8000) {
        lvLag.samples.push(ms); if (lvLag.samples.length > 15) lvLag.samples.shift();
        const sorted = lvLag.samples.slice().sort((a, b) => a - b); lvLagMs = Math.round(sorted[sorted.length >> 1]);
        if (lvSync === "auto") applyLiveSync();
      }
    }
  }
  lvCursor = at + buf.duration;
  lvChunksN++;
  if (lvStats) {
    lvStats.voiceMs += buf.duration * 1000;
    // Google keeps sending chunks while it has nothing to say (a video already in the voice
    // language): they are silence, and counting them made the popup say "Speaking".
    let e = 0; for (let i = 0; i < f.length; i += 8) e += f[i] * f[i];
    if (Math.sqrt(e / Math.max(1, f.length / 8)) > 0.01) lvStats.loudMs += buf.duration * 1000;
  }
  lvScheduled.push(src);
  src.onended = () => { const i = lvScheduled.indexOf(src); if (i >= 0) lvScheduled.splice(i, 1); };
}

function clearLiveAudio() {
  for (const s of lvScheduled.splice(0)) { try { s.stop(); } catch {} }
  lvCursor = 0;
}

// Streamed transcription chunks arrive as DELTAS, CUMULATIVE snapshots — which
// may also REVISE earlier words — or overlapping fragments, depending on the
// model's mood. Blind += duplicated words on screen (the operator's "appends
// words to the same word"). Strategy: the first snapshot proves the channel is
// cumulative, and from then on the LATEST snapshot simply wins (revisions
// included); otherwise merge by overlap; otherwise append a true delta.
function mergeStreamText(chan, prev, add) {
  if (!add) return prev;
  if (!prev) return add;
  if (add.startsWith(prev)) { lvChanMode[chan] = "cum"; return add; }
  if (lvChanMode[chan] === "cum") {
    // Cumulative channel that rewrote earlier words — replace, unless the new
    // text is a stray sliver (guard against a lone fragment nuking the line).
    return add.length * 2 >= prev.length ? add : prev;
  }
  const max = Math.min(prev.length, add.length);
  for (let k = max; k > 0; k--) if (prev.endsWith(add.slice(0, k))) return prev + add.slice(k); // overlap join
  return prev + add;                                    // pure delta
}

// The part of a growing transcript that is on screen. The text is cut into pages from its
// START, at word ends (and at a sentence end once a page is more than half full), and the
// last page is shown: a page only grows at its end, so the words already on screen stay where
// they are. The tail window used before moved its start with every new word, so the whole
// block re-wrapped several times a second while saying the same thing (operator, 2026-12-04).
function displayPage(s, cap) {
  let page = "";
  for (const w of String(s || "").trim().split(/\s+/).filter(Boolean)) {
    const full = page.length + 1 + w.length > cap;
    const sentenceDone = page.length >= cap * 0.55 && /[.!?\u061f\u3002\u2026]["')\]]?$/.test(page);
    page = page && (full || sentenceDone) ? w : page ? page + " " + w : w;
  }
  return page;
}

function sendLiveText(final) {
  const orig = displayPage(lvTurn.orig, 90), out = displayPage(lvTurn.out, 90);
  if (orig || out) chrome.runtime.sendMessage({ type: "LIVE_TEXT", original: orig, translated: out, partial: !final });
  if (final) lvTurn = { orig: "", out: "" };
}

function flushLiveText() {
  clearTimeout(lvFlushT); lvFlushT = 0;
  clearTimeout(lvPartialT); lvPartialT = 0;
  sendLiveText(true);
}

function pcmToBase64(i16) {
  const bytes = new Uint8Array(i16.buffer);
  let bin = "";
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  return btoa(bin);
}

function liveStop(reason) {
  lvClosing = true;
  const wasRunning = lvRunning;
  lvRunning = false;
  lvStarting = false;
  clearTimeout(lvRenewT); lvRenewT = 0; lvRenewing = false;
  clearTimeout(lvFlushT);
  clearTimeout(lvPartialT); lvPartialT = 0;
  clearInterval(lvStatsT); lvStatsT = 0; lvStats = null; lvLastActivityAt = 0;
  clearLiveAudio();
  try { lvProc && lvProc.port && lvProc.port.close(); } catch {}
  try { lvProc && lvProc.disconnect(); } catch {}
  try { lvSrc && lvSrc.disconnect(); } catch {}
  try { lvCtxIn && lvCtxIn.close(); } catch {}
  try { lvCtxOut && lvCtxOut.close(); } catch {}
  try { lvCtxPass && lvCtxPass.close(); } catch {}
  try { lvWs && lvWs.close(); } catch {}
  lvCtxIn = lvSrc = lvProc = lvCtxOut = lvCtxPass = lvWs = lvDelay = null;
  if (lvStream) { lvStream.getTracks().forEach((t) => t.stop()); lvStream = null; }
  if (wasRunning || reason === "stopped") lvState(false, reason === "idle" ? "Auto-stopped — 5 min with no audio to translate. Press Start to resume." : null);
}
