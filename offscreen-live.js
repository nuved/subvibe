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
// After a seek, what the model still says was heard BEFORE it: about one lag of voice and words that belong to the
// old spot. They are dropped until then (operator, 2026-12-06: after jumping, the line stuck and was out of sync).
let lvSeekMuteUntil = 0;
// The video paused (operator, 2026-12-06: "the moment I stop, a second or two of voice still plays and the line
// changes"). The model still answers the audio it got just before the pause; that answer waits: both output
// contexts (the voice, and the original held back by the DelayNode) are suspended and the words held, and play
// picks them up where they stopped.
let lvVidPaused = false, lvHeldText = null;
// What the tab's clock last said, apart from the hold itself: the hold follows the clock's CHANGES, so a hold
// let go by lvTabSound stays let go until the video really pauses again.
let lvClockPaused = false, lvLoudMs = 0;
function lvClockSays(paused) {
  if (paused === lvClockPaused) return;
  lvClockPaused = paused;
  lvHoldForPause(paused);
}
// While Live runs the tab's own sound is captured and reaches the speaker only through this page, so a hold that
// is wrong is a silent tab. The tab's sound is the proof: a paused video makes none, and a second of it while we
// hold means the clock is wrong or no longer coming (another player on the page, a tab that stopped reporting).
function lvTabSound(f32) {
  let e = 0; for (let i = 0; i < f32.length; i += 4) e += f32[i] * f32[i];
  lvLoudMs = Math.sqrt(e / Math.max(1, f32.length / 4)) > 0.02 ? lvLoudMs + f32.length / 16 : 0;
  if (lvVidPaused && lvLoudMs >= 1000) lvHoldForPause(false);
}
function lvHoldForPause(paused) {
  if (paused === lvVidPaused) return;
  lvVidPaused = paused;
  for (const c of [lvCtxOut, lvCtxPass]) if (c && c.state !== "closed") (paused ? c.suspend() : c.resume()).catch(() => {});
  if (!paused && lvHeldText) {
    const h = lvHeldText; lvHeldText = null;
    chrome.runtime.sendMessage({ type: "LIVE_TEXT", original: h.orig, translated: h.out, partial: !h.final }).catch(() => {});
  }
}
let lvChanMode = { orig: null, out: null }; // per-channel stream shape: null=unknown, "cum"=cumulative snapshots
let lvDbgN = 0; // raw-chunk forensics counter (see the onmessage debug log)
let lvStats = null, lvStatsT = 0; // popup-visible flow counters — no console spelunking
let lvLastActivityAt = 0;         // ts of the last heard/spoken audio — idle = now − this
const LV_IDLE_MS = 5 * 60 * 1000; // auto-stop after 5 min with nothing heard/spoken (video ended/paused)
let lvChunksN = 0, lvIntsN = 0;   // audio chunks scheduled / server "interrupted" signals — playback forensics
let lvIsTranslate = false;        // translate models have their own setup contract (translationConfig, no text)
let lvRenewT = 0, lvRenewing = false; // GoAway-scheduled session renewal — close cleanly BEFORE Google's cutoff, reconnect silently
let lvCfg = null; // {deviceId, target, model, key, sysAsContent}
let lvOpened = false;  // a session reached setupComplete (setup failures are handled differently from drops)
let lvLiveGain = null, lvPassGain = null; // Live's own voice goes through this, so it steps aside while a kept sentence plays
// Sync (store review 2026-10-01: the voice lags the video and there was no way to line it up). The translate
// model runs ~3 s behind by design, so the ORIGINAL we play under the voice is delayed to match it.
// lvSync: "auto" (the measured lag), "off", or seconds. Lag = speech onset in the tab → first voiced output heard.
let lvSync = "auto", lvDelay = null, lvLagMs = 0;
const lvLag = { quietSince: 0, onsetAt: 0, samples: [] };
const lvSyncSecs = () => (kv && kv.covered ? 0 : lvSync === "off" ? 0 : lvSync === "auto" ? lvLagMs / 1000 : Math.max(0, Math.min(5, +lvSync || 0)));
function applyLiveSync() { if (lvDelay && lvCtxPass) lvDelay.delayTime.setTargetAtTime(lvSyncSecs(), lvCtxPass.currentTime, 0.4); }

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg) return;
  if (msg.type === "LIVE_PING") { sendResponse({ pong: true }); return; } // readiness handshake — see background LIVE_START
  if (msg.type === "LIVE_START") liveStart(msg);
  else if (msg.type === "LIVE_SYNC") { lvSync = String(msg.sync || "auto"); applyLiveSync(); }
  else if (msg.type === "LIVE_VCLOCK") kvClock(msg);
  else if (msg.type === "LIVE_ORIGVOL") { if (lvCfg) lvCfg.passVol = Math.max(0, Math.min(1, +msg.vol || 0)); if (lvPassGain && lvCtxPass) lvPassGain.gain.setTargetAtTime(lvCfg.passVol, lvCtxPass.currentTime, 0.05); }
  else if (msg.type === "LIVE_VOICE_FORGET") kvForget(String(msg.prefix || ""));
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

const lvState = (running, error, stage) => chrome.runtime.sendMessage({ type: "LIVE_STATE", running, error: error || null, stage: stage || null, stats: lvStats && running ? { secs: Math.round((Date.now() - lvStats.t0) / 1000), upSecs: Math.round(lvStats.upSamples / 16000), heard: lvStats.textIn, spoke: lvStats.textOut, voiceSecs: Math.round(lvStats.voiceMs / 1000), loudSecs: Math.round(lvStats.loudMs / 1000), heardTail: lvStats.heardTail, chunks: lvChunksN, ints: lvIntsN, ctx: lvCtxOut ? lvCtxOut.state : "—", tgt: lvCfg ? lvCfg.targetCode : "?", idleSecs: lvLastActivityAt ? Math.round((Date.now() - lvLastActivityAt) / 1000) : 0, lagMs: lvLagMs, syncMs: lvDelay ? Math.round(lvSyncSecs() * 1000) : null, kept: kvStats() } : null });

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
    passVol: msg.streamId && typeof msg.origVol === "number" ? msg.origVol : 0, tab: !!msg.streamId };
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
  lvRunning = true; lvClosing = false; lvRetries = 0; lvOpened = false;
  lvTurn = { orig: "", out: "" };
  lvChanMode = { orig: null, out: null }; // re-learn the stream shape per session
  if (msg.streamId) {
    // Tab audio: Live's voice is kept with the video's time and replayed on the picture where the video
    // was heard before (kvDecide). The connection to Google opens only where it is needed, so the
    // capture pipe (and the original's passthrough) start now, not on setupComplete.
    kvBegin();
    startLivePipe();
    lvStats = { t0: Date.now(), upSamples: 0, textIn: 0, textOut: 0, voiceMs: 0, loudMs: 0, heardTail: "" }; lvLastActivityAt = Date.now();
    lvState(true);
    if (!lvStatsT) lvStatsT = setInterval(lvHeartbeat, 2000);
    // No clock from the tab (a live stream sends one too; a page we can't read sends none): today's Live.
    setTimeout(() => { if (lvRunning && kv && !kv.lastClockAt && !lvWs) connectLive(); }, 1500);
    return;
  }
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
      lvRetries = 0; lvOpened = true;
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
      if (!lvIsTranslate) { clearLiveAudio(); lvTurn = { orig: "", out: "" }; if (kv) { kv.line = null; kv.outFrom = 0; kv.origFrom = 0; } }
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
    if (sc.outputTranscription && sc.outputTranscription.text) { lvTurn.out = mergeStreamText("out", lvTurn.out, sc.outputTranscription.text); kvText(); if (lvStats) lvStats.textOut++; lvLastActivityAt = Date.now(); }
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
    if (kv && kv.covered && lvOpened) {
      // The kept voice is playing: no reason to talk to Google. kvDecide opens a session again
      // when the video reaches a part that was never heard.
      lvRenewing = false; lvWs = null;
      lvState(true);
      return;
    }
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
    if (!lvOpened) {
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
  if ((lvCfg.passVol > 0 || lvCfg.tab) && !lvCtxPass) { // tab audio: always built, so the volume can be turned up while it runs
    // Keep the captured tab audible under the translation — at NATIVE sample
    // rate (a separate context), not the 16kHz upload rate, so the original
    // keeps its full quality.
    lvCtxPass = new AudioContext();
    if (lvVidPaused) lvCtxPass.suspend().catch(() => {});
    else if (lvCtxPass.state === "suspended") lvCtxPass.resume().catch(() => {});
    const pSrc = lvCtxPass.createMediaStreamSource(lvStream);
    const pGain = lvPassGain = lvCtxPass.createGain();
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
    lvTabSound(f32);
    if (kv && kv.covered) return; // the kept voice is playing: nothing goes to Google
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
    else {
      const quiet = lvLag.quietSince ? now - lvLag.quietSince : 0;
      if (quiet > 700 && !lvLag.onsetAt) lvLag.onsetAt = now;
      if (quiet > 300) kvOnset(f32.length / 16);
      lvLag.quietSince = 0;
    }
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
function ensureOut() {
  if (!lvCtxOut) {
    lvCtxOut = new AudioContext({ sampleRate: 24000 });
    lvCursor = 0;
    // Belt and braces: a suspended context schedules silently forever.
    if (lvVidPaused) lvCtxOut.suspend().catch(() => {}); // made during a pause: waits like the rest
    else if (lvCtxOut.state === "suspended") lvCtxOut.resume().catch(() => {});
    lvLiveGain = lvCtxOut.createGain(); lvDucked = false;
    lvLiveGain.connect(lvCtxOut.destination);
  }
  return lvCtxOut;
}

function scheduleLiveAudio(b64, mime) {
  if (Date.now() < lvSeekMuteUntil) return; // the old spot's voice
  ensureOut();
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
  let voiced; { let e = 0; for (let i = 0; i < f.length; i += 8) e += f[i] * f[i]; voiced = Math.sqrt(e / Math.max(1, f.length / 8)) > 0.01; }
  kvPiece(f, buf.duration * 1000, voiced);
  // Silence is not queued behind voice still waiting to be heard. Google sends chunks all the time, silent ones
  // when it has nothing to say, and each is played after the one before. While the video is paused the output
  // stands still, so a pause of 30 s queued 30 s of silence: after play the voice came that much later than its
  // words on the screen, and every pause added to it (operator, 2026-12-09: "no sound for a long time" after a
  // stop; "subtitles ahead of the voice" after several). Dropping the silence lets the voice catch up at once.
  if (!voiced && lvCursor - lvCtxOut.currentTime > 0.15) return;
  const src = lvCtxOut.createBufferSource();
  src.buffer = buf;
  src.connect(lvLiveGain);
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
  if (Date.now() < lvSeekMuteUntil) { lvTurn = { orig: "", out: "" }; if (kv) { kv.line = null; kv.outFrom = 0; kv.origFrom = 0; } return; } // the old spot's words
  if (final) kvLineDone();
  // The spoken line goes whole (up to a long page): the video's row pages it by its own width at clause ends
  // (content/common.js liveFitStep). Cut here at 90 characters too, two pagers left a word or two alone on a
  // row ("mir") and started the next mid-phrase, seen on the operator's German video 2026-12-06.
  const orig = displayPage(lvTurn.orig, 400), out = displayPage(lvTurn.out, 90);
  // While the kept voice plays, its kept lines are on screen (the tab's subtitle engine, kvSendKept). The live session's last words from before
  // the rewind would alternate with it, a line flashing between two texts.
  if (kv && kv.covered) { if (final) lvTurn = { orig: "", out: "" }; return; }
  if (lvVidPaused) { if (orig || out) lvHeldText = { orig, out, final }; if (final) lvTurn = { orig: "", out: "" }; return; }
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
  kvEnd();
  try { lvProc && lvProc.port && lvProc.port.close(); } catch {}
  try { lvProc && lvProc.disconnect(); } catch {}
  try { lvSrc && lvSrc.disconnect(); } catch {}
  try { lvCtxIn && lvCtxIn.close(); } catch {}
  try { lvCtxOut && lvCtxOut.close(); } catch {}
  try { lvCtxPass && lvCtxPass.close(); } catch {}
  try { lvWs && lvWs.close(); } catch {}
  lvVidPaused = false; lvHeldText = null; lvClockPaused = false; lvLoudMs = 0;
  lvCtxIn = lvSrc = lvProc = lvCtxOut = lvCtxPass = lvWs = lvDelay = lvLiveGain = lvPassGain = null;
  if (lvStream) { lvStream.getTracks().forEach((t) => t.stop()); lvStream = null; }
  if (wasRunning || reason === "stopped") lvState(false, reason === "idle" ? "Auto-stopped — 5 min with no audio to translate. Press Start to resume." : null);
}

// ── Live's voice kept on the device, replayed on the picture (shared/livevoice.js) ────────────────
// The store review of 2026-10-01: the voice lags the video and can't be lined up. The lag is the model's
// (it hears before it speaks), so the voice is kept per sentence with the video time its speech began,
// and a part of the video heard once plays its kept voice on the picture, with the − / + nudge, and
// nothing goes to Google there. Tab capture on recorded video only; live streams and the microphone
// keep the voice as it comes.
const LV = globalThis.SV_LIVEVOICE;
const OPUS = { codec: "opus", sampleRate: 24000, numberOfChannels: 1, bitrate: 24000 };
let kv = null, kvOpusOk = null;
const wallNow = () => performance.timeOrigin + performance.now();

function kvBegin() {
  kv = {
    off: false, base: null, target: lvCfg ? lvCfg.targetCode : "", loaded: false, lastClockAt: 0,
    hist: [], onsets: [], cut: LV.cutter(), prev: null, textFrom: 0,
    ranges: { open: null, done: [] }, rangesDirty: false, rangesSavedAt: 0,
    items: [], decoded: new Map(), loading: new Set(), playing: new Map(), started: new Set(), round: 0,
    placed: [], line: null, pendLines: [], lines: [], linesDirty: false, linesRev: 0, keptSig: "", outFrom: 0, origFrom: 0,
    shift: 0, covered: false, coveredSince: 0, rec: false, epoch: -1, paused: true, tick: 0, putQ: Promise.resolve(),
  };
  kv.tick = setInterval(() => { kvDuck(); kvDecide(); }, 100);
}

function kvEnd() {
  if (!kv) return;
  const k = kv;
  clearInterval(k.tick);
  kvStopAll();
  const u = k.cut.flush();
  if (u) kvStore(u, k);
  kvLineDone(true); // Live stopped mid-turn: what was said so far is kept too
  kvSaveRanges(k, true);
  kv = null;
}

function kvStats() {
  if (!kv || kv.off) return null;
  let ms = 0; for (const it of kv.items) ms += it.ms;
  return { on: kv.covered, keptSecs: Math.round(ms / 1000), shift: kv.shift, playing: kv.playing.size > 0, base: kv.base, connected: !!(lvWs && lvOpened) };
}

// The tab's clock (content/common.js liveClockSend), twice a second and on play/pause/seek/rate.
function kvClock(m) {
  if (!kv || !lvRunning) return;
  // A live stream has no timeline to keep a voice on: today's Live. But a video that is only loading can look
  // live for a moment (no length yet), and that used to switch the kept voice off for the whole session, with the
  // tab left showing the lines of the video before: Live's voice and no words (operator, 2026-12-09, going from
  // a Short to a video). So: live for 2 s before it counts, the tab is told, and 3 s of "not live" brings it back.
  if (m.live) {
    kv.notLiveSince = 0;
    if (kv.off) return;
    if (!kv.liveSince) kv.liveSince = Date.now();
    if (Date.now() - kv.liveSince < 2000) return;
    kv.off = true; kv.covered = false; kvStopAll(); applyLiveSync(); kvSendKept(kv, []);
    lvClockSays(false); // no clock is read from here on: nothing may stay held
    if (!lvWs) connectLive();
    return;
  }
  kv.liveSince = 0;
  if (kv.off) {
    if (!kv.notLiveSince) kv.notLiveSince = Date.now();
    if (Date.now() - kv.notLiveSince < 3000) return;
    kv.off = false; kv.notLiveSince = 0; kv.base = null; kv.hist = []; kv.epoch = -1; kv.paused = true; // as a new video: loaded below
  }
  kv.lastClockAt = Date.now();
  if (m.base !== kv.base) kvLoad(String(m.base || ""));
  const shift = LV.clampShift(m.shift);
  if (shift !== kv.shift) { kv.shift = shift; kvStopAll(); }
  // Both pages stamp with performance.timeOrigin + now(). Should the two disagree (a system clock step between
  // their births), the arrival time stands in: a message takes a few ms, a disagreement would misplace every sentence.
  const wall = Math.abs(wallNow() - +m.wall) > 250 ? wallNow() - 5 : +m.wall;
  const s = LV.ingest(kv.hist, { wall, videoMs: +m.videoMs, rate: +m.rate || 1, paused: !!m.paused, base: kv.base, rec: kv.rec }, wallNow());
  if (s.epoch !== kv.epoch && kv.epoch >= 0) kvSeeked(); // not the first clock of the session
  lvClockSays(m.vid !== false && !!s.paused); // no video found on the page: never hold the voice for it, and let go of a hold
  if (s.epoch !== kv.epoch || s.paused !== kv.paused) { kv.epoch = s.epoch; kv.paused = s.paused; kvStopAll(); }
  for (const p of kv.playing.values()) { try { p.src.playbackRate.value = s.rate; } catch {} }
  kvDecide();
}

// A seek: the voice queued for the old spot stops, its words and half-built line are dropped, and for about one
// lag nothing more from the old spot reaches the speaker or the screen. The tab cleared its lines itself.
function kvSeeked() {
  // What the old spot said up to the seek is kept, not dropped: the sentence of voice still open is closed (else
  // the new spot's voice would be added to it), and the words so far become a line at once (a rewind of a few
  // seconds lands on them). A long turn used to vanish here whole, and a rewind found no words.
  if (kv && !kv.off) { const u = kv.cut.flush(); if (u) kvStore(u, kv); kvLineDone(true); kvResolveLines(kv); }
  clearLiveAudio();
  lvTurn = { orig: "", out: "" };
  clearTimeout(lvPartialT); lvPartialT = 0; clearTimeout(lvFlushT); lvFlushT = 0;
  lvSeekMuteUntil = Date.now() + Math.min(3500, Math.max(800, (lvLagMs || 1500) + 300));
  if (kv) kv.line = null;
  lvHeldText = null;
}

async function kvLoad(base) {
  const k = kv;
  if (k.base) { kvSaveRanges(k, true); const u = k.cut.flush(); if (u) kvStore(u, k); }
  k.base = base; k.loaded = false; k.items = []; k.ranges = { open: null, done: [] }; k.onsets = []; k.prev = null;
  k.lines = []; k.pendLines = []; k.line = null; k.linesRev++; kvSendKept(k, []);
  k.decoded.clear(); k.started.clear(); kvStopAll();
  if (!base) return;
  const r = await chrome.runtime.sendMessage({ type: "LIVE_VOICE_INDEX", prefix: LV.prefix(base, k.target) }).catch(() => null);
  if (kv !== k || k.base !== base) return;
  k.items = ((r && r.items) || []).map((x) => ({ key: x.key, v: LV.vOfKey(x.key), ms: x.ms || 0 })).filter((x) => x.v != null).sort((a, b) => a.v - b.v);
  k.ranges.done = LV.mergeRanges(k.ranges.done.concat((r && r.ranges) || []));
  k.lines = ((r && r.lines) || []).filter((l) => l && l.text && l.end > l.v);
  k.linesRev++;
  k.loaded = true;
  kvDecide();
}

// Every 100 ms and on every clock: covered or not, connect or not, grow the heard range, play what is due.
function kvDecide() {
  const k = kv;
  if (!k || k.off || !lvRunning || !k.loaded || !k.hist.length) return;
  const now = wallNow(), s = LV.sampleAt(k.hist, now), t = LV.videoAt(k.hist, now);
  if (!s || t == null) return;
  // The tab has not said for 5 s where the video is (it does twice a second, paused or not): what we have is a
  // guess. Nothing is replayed, shown or kept on a guess; Google speaks, as on a first viewing.
  if (Date.now() - k.lastClockAt > 5000) {
    if (k.covered || k.playing.size) { k.covered = false; k.coveredSince = 0; kvStopAll(); applyLiveSync(); lvState(true); }
    if (!lvWs) connectLive();
    kvSendKept(k, []);
    return;
  }
  const ranges = LV.backed(LV.allRanges(k.ranges), k.items); // heard AND a voice kept near: see backed()
  const cov = LV.covered(ranges, t);
  if (cov !== k.covered) {
    k.covered = cov; k.coveredSince = cov ? Date.now() : 0;
    applyLiveSync(); // the original plays on time under the kept voice, held back under the live one
    lvState(true);
  }
  const rec = !cov && !!(lvWs && lvWs.readyState === WebSocket.OPEN && lvOpened);
  if (rec !== k.rec) { k.rec = rec; LV.ingest(k.hist, { ...s, wall: now, videoMs: t, rec }, now); }
  // A part not kept, now or within 3 s: Google again. The handshake takes about a second, so it starts ahead:
  // the first words of that part are heard too.
  const ahead = LV.covered(ranges, t + 3000 * (s.rate || 1));
  if ((!cov || !ahead) && !lvWs) connectLive();
  // Covered for a while with a session open: close it, so a second viewing really talks to nobody.
  if (cov && ahead && lvWs && lvOpened && Date.now() - k.coveredSince > 20000 && lvWs.readyState === WebSocket.OPEN) { try { lvWs.close(1000, "kept voice"); } catch {} }
  kvResolveLines(k);
  if (LV.growRange(k.ranges, k.hist, now, lvLagMs)) {
    if (k.ranges.open && k.ranges.open.base !== k.base) k.ranges.open = null;
    k.rangesDirty = true;
  }
  if ((k.rangesDirty || k.linesDirty) && Date.now() - k.rangesSavedAt > 5000) kvSaveRanges(k);
  kvSendKept(k, ranges); // paused too: a seek while paused lands on its kept line
  if (s.paused) return;
  kvReplay(t, s.rate || 1, ranges);
}

function kvReplay(t, rate, ranges) {
  const k = kv;
  const kept = k.items.filter((it) => LV.inRanges(ranges, it.v));
  // Decode ahead (−5 s … +30 s) and let go of what is far behind.
  const want = kept.filter((it) => it.v + it.ms > t - 5000 && it.v < t + 30000);
  kvFetch(want.filter((it) => !k.decoded.has(it.key) && !k.loading.has(it.key)).map((it) => it.key));
  if (k.decoded.size > 60) for (const key of [...k.decoded.keys()]) if (!want.some((it) => it.key === key)) k.decoded.delete(key);
  const ctx = ensureOut();
  for (const d of LV.due(kept, t, k.shift, 400)) {
    const key = d.item.key;
    if (k.playing.has(key) || k.started.has(key + "@" + k.round)) continue;
    const rec = k.decoded.get(key);
    if (!rec) continue;
    const src = ctx.createBufferSource();
    src.buffer = rec.buf;
    src.playbackRate.value = rate;
    src.connect(ctx.destination);
    const off = d.offsetMs / 1000;
    if (off >= rec.buf.duration) continue;
    // One voice at a time. Each sentence is kept at the moment its speech began, and a translation is often longer
    // than the time to the next sentence, so two kept sentences can overlap (operator, 2026-12-09: "two voices at
    // the beginning"; 0.1-9.9 s and 6.4-21.4 s). Live never did that: it spoke one after the other. So does the
    // replay: a sentence waits for the one before it to end.
    // Live's own voice counts too: what Google is still saying about a part that was not kept is heard out.
    let busy = lvCursor > ctx.currentTime ? lvCursor : 0; for (const p of k.playing.values()) busy = Math.max(busy, p.end || 0);
    const startAt = Math.max(ctx.currentTime + Math.max(0, (d.at - t) / rate / 1000), busy), inS = startAt - ctx.currentTime;
    src.start(startAt, off);
    k.started.add(key + "@" + k.round);
    k.playing.set(key, { src, start: startAt, end: startAt + (rec.buf.duration - off) / rate });
    lvLastActivityAt = Date.now(); // a replay is not idle
    // Live's own voice steps aside while this sounds: kvDuck, from what is sounding now, not from a timer set here.
    src.onended = () => {
      if (kv !== k) return;
      k.playing.delete(key);
      kvDuck();
    };
  }
}

// The voice's words on replay: where the kept voice plays, its kept lines go to the tab as timed cues
// (shared/livevoice.js cuesOf) and the tab's subtitle engine shows them on the video's time, with the same
// nudge as the voice, so the text and the voice are one. Sent when the playhead enters a kept part, when a
// line is added there, and {covered: false} when it leaves; the first viewing grows its line as before.
// Sent again every 10 s while on: a tab reloaded inside a kept part has nothing until it hears it (the tab only
// re-reads the list when it changed).
function kvSendKept(k, ranges) {
  const on = !!(k.covered && k.lines.length);
  const sig = on ? k.base + "|" + k.linesRev + "|" + k.items.length + "|" + ranges.length : "";
  if (sig === k.keptSig && !(on && Date.now() - (k.keptAt || 0) > 10000)) return;
  k.keptSig = sig; k.keptAt = Date.now();
  const cues = on ? LV.cuesOf(k.lines, k.items, ranges) : [];
  chrome.runtime.sendMessage({ type: "LIVE_KEPT", covered: on, base: k.base, target: k.target, cues }).catch(() => {});
}

function kvStopAll() {
  const k = kv;
  if (!k) return;
  for (const p of k.playing.values()) { try { p.src.onended = null; p.src.stop(); } catch {} }
  k.playing.clear();
  k.round++; // what was cut off may start again (from where the video now is)
  kvDuck();
}

// Live's own voice is turned down while a kept sentence sounds, and only then. It used to be turned down by a
// change set on the audio clock for the moment the kept sentence would start, and turned up again when that
// sentence ended. A pause or a seek in between stopped the sentence (so it never "ended") after turning the
// voice up, and then the change still waiting on the clock turned it down, with nothing left to turn it up: Live
// went on, its words showed, and no voice was heard until the next kept sentence happened to end (operator,
// 2026-12-09, recorder: four pauses in ten seconds, then gain 0 with nothing playing for over a minute; the
// store's 1330.6 has the same, in a narrower window). Now the volume is set from what is sounding at this
// moment, ten times a second and at every start and stop; nothing is left waiting on the clock.
let lvDucked = false;
function kvDuck() {
  if (!lvLiveGain || !lvCtxOut) { lvDucked = false; return; }
  const now = lvCtxOut.currentTime;
  let sounding = false;
  if (kv) for (const p of kv.playing.values()) if ((p.start || 0) <= now + 0.12) { sounding = true; break; }
  if (sounding === lvDucked) return;
  lvDucked = sounding;
  // Every change first clears whatever was set before it, so no earlier change can come after a later one.
  const g = lvLiveGain.gain;
  try { g.cancelScheduledValues(0); } catch {}
  g.setTargetAtTime(sounding ? 0 : 1, now, sounding ? 0.05 : 0.1);
}

async function kvFetch(keys) {
  const k = kv;
  if (!keys.length) return;
  keys = keys.slice(0, 8);
  keys.forEach((x) => k.loading.add(x));
  const r = await chrome.runtime.sendMessage({ type: "LIVE_VOICE_GET", keys }).catch(() => null);
  for (const key of keys) {
    const val = r && r.items && r.items[key];
    try { if (val && kv === k) k.decoded.set(key, { buf: await kvDecode(val), text: val.text || "" }); } catch (e) { console.warn("[SubVibe live] kept voice unreadable", key, e && e.message); }
    k.loading.delete(key);
  }
}

// "Forget it" in the popup: this video's kept voice goes (all languages). The capture page drops what it holds
// first, so a sentence still being written can't bring it back; the background deletes when Live is off.
function kvForget(prefix) {
  const k = kv;
  if (!k || !prefix) return;
  if (k.base && (k.base + ":live:").startsWith(prefix)) {
    kvStopAll();
    k.items = []; k.decoded.clear(); k.ranges = { open: null, done: [] }; k.rangesDirty = false;
    k.lines = []; k.pendLines = []; k.linesDirty = false; k.linesRev++;
    k.covered = false; applyLiveSync(); kvSendKept(k, []);
  }
  k.putQ = k.putQ.then(() => chrome.runtime.sendMessage({ type: "AUDIO_DELETE", prefix }).catch(() => {}));
}

// ── keeping ──
function kvOnset(blockMs) {
  const k = kv;
  if (!k || k.off || !k.hist.length) return;
  const wall = wallNow() - blockMs; // the speech began somewhere in the 100 ms block that showed it
  const v = LV.videoAt(k.hist, wall), s = LV.sampleAt(k.hist, wall);
  if (v == null || !s || s.paused) return;
  k.onsets.push({ wall, v, base: k.base });
  while (k.onsets.length && k.onsets[0].wall < wall - 12000) k.onsets.shift();
}

function kvPiece(f, ms, voiced) {
  const k = kv;
  if (!k || k.off) return;
  const wasOpen = k.cut.open();
  const u = k.cut.push({ voiced, ms, wall: wallNow(), f: f.slice() });
  if (!wasOpen && k.cut.open()) k.textFrom = lvTurn.out.length; // the voice's words from here on are this sentence's
  if (u) kvStore(u, k);
}
function kvText() {
  const k = kv;
  if (!k || k.off) return;
  if (lvTurn.out.length < k.outFrom || lvTurn.orig.length < k.origFrom) { k.outFrom = 0; k.origFrom = 0; } // a new turn began
  if (!k.line) k.line = { firstWall: wallNow(), lastWall: 0, text: "" };
  const out = lvTurn.out.slice(k.outFrom), orig = lvTurn.orig.slice(k.origFrom);
  k.line.text = out; k.line.orig = orig;
  // A turn ends only at a pause in speech; in a talk or a film that can be minutes. It is kept in pieces as it
  // grows (shared/livevoice.js pieceCut, at a settled sentence end), so a rewind finds its words.
  const c = LV.pieceCut(out, orig);
  if (c) {
    const now = wallNow();
    k.pendLines.push({ firstWall: k.line.firstWall, lastWall: now, text: out.slice(0, c.out).trim(), orig: orig.slice(0, c.orig).trim() });
    k.outFrom += c.out; k.origFrom += c.orig;
    k.line = { firstWall: now, lastWall: 0, text: out.slice(c.out), orig: orig.slice(c.orig) };
  }
  if (!k.cut.open()) return;
  if (lvTurn.out.length < k.textFrom) k.textFrom = 0; // a new turn began
  k.cut.text(lvTurn.out.slice(k.textFrom).trim());
}

// A turn of the transcript finished (sendLiveText final), or a seek or a stop cut it (ready: its voice is closed
// already, no need to wait): the rest of it after the pieces kept so far waits until its sentences are placed.
function kvLineDone(ready) {
  const k = kv;
  if (!k || k.off) return;
  const l = k.line;
  const out = String(lvTurn.out || "").slice(k.outFrom).trim(), orig = String(lvTurn.orig || "").slice(k.origFrom).trim();
  k.line = null; k.outFrom = 0; k.origFrom = 0;
  if (ready) for (const p of k.pendLines) p.ready = true; // the voice is closed: earlier pieces first, in order
  if (!l || !out) return;
  l.lastWall = wallNow(); l.text = out; l.orig = orig;
  if (ready) l.ready = true;
  k.pendLines.push(l);
}
function kvResolveLines(k) {
  if (!k.pendLines.length) return;
  const now = wallNow(), open = k.cut.since();
  k.pendLines = k.pendLines.filter((l) => {
    if (!l.ready && now - l.lastWall < 3000) return true; // its last sentence may still be closing
    // The voice spoken with it is still going on (continuous speech closes only every 15 s) and is placed on the
    // video when it closes: the line waits for that, or it would find no sentence and be dropped.
    if (open && open <= l.lastWall + 500 && now - l.lastWall < 25000) return true;
    const span = LV.spanOf(k.placed, l);
    if (span && span.base === k.base) { k.lines = LV.mergeLines(k.lines, { v: span.v, end: span.end, text: l.text.slice(0, 1000), orig: (l.orig || "").slice(0, 1000) }); k.linesDirty = true; k.linesRev++; }
    return false;
  });
}

// A sentence that was spoken and can't be kept: its part of the video is taken out of the heard ranges, so a
// replay asks Google again and does not play silence under the kept line. The part: from where the video was
// one lag (and a margin) before its first voice, to where it was at its last.
function kvLost(u, k) {
  if (kv !== k || !k.hist.length) return;
  const last = u.pieces[u.pieces.length - 1];
  let a = LV.videoAt(k.hist, u.firstWall - Math.max(lvLagMs || 0, 1500) - 1500);
  const b = LV.videoAt(k.hist, last.wall);
  if (a == null) a = k.hist[0].videoMs;
  if (b == null || !(b > a) || b - a > 60000) return; // a seek in between: no part to name
  if (LV.punch(k.ranges, a, b)) k.rangesDirty = true;
}

async function kvStore(u, k) {
  if (Date.now() - k.lastClockAt > 5000) { k.prev = null; return; } // no clock: where it belongs is a guess; played, not kept
  const p = LV.place(u, { onsets: k.onsets, lagMs: lvLagMs, hist: k.hist, prev: k.prev });
  const last = u.pieces[u.pieces.length - 1];
  k.prev = p ? { cut: u.cut, endWall: last.wall, v: p.v, ms: u.ms, base: p.base } : null;
  if (!p || !p.base || u.ms < 250) { if (u.ms >= 250) kvLost(u, k); return; } // a sentence we can't place is played, not kept
  if (k.base === p.base && LV.fragmentOf(k.items, p.v, u.ms)) return; // a few words on a kept sentence: the sentence stays
  k.placed.push({ firstWall: u.firstWall, v: p.v, ms: u.ms, base: p.base });
  while (k.placed.length && k.placed[0].firstWall < wallNow() - 60000) k.placed.shift();
  const n = u.pieces.reduce((a, x) => a + x.f.length, 0), f32 = new Float32Array(n);
  let o = 0; for (const x of u.pieces) { f32.set(x.f, o); o += x.f.length; }
  const target = k.target;
  const key = LV.keyOf(p.base, target, p.v);
  let enc;
  try { enc = await kvEncode(f32); } catch (e) { console.warn("[SubVibe live] encode", e && e.message); kvLost(u, k); return; }
  const val = { ...enc, ms: Math.round(n / 24), v: p.v, how: p.how, text: String(u.text || "").slice(0, 400), createdAt: new Date().toISOString() };
  const sameVideo = k.base === p.base;
  const drops = sameVideo ? LV.replaced(k.items, p.v, val.ms).map((it) => it.key).filter((x) => x !== key) : [];
  if (sameVideo) {
    k.items = k.items.filter((it) => !drops.includes(it.key) && it.key !== key).concat({ key, v: p.v, ms: val.ms }).sort((a, b) => a.v - b.v);
    k.decoded.delete(key);
  }
  k.putQ = k.putQ.then(() => chrome.runtime.sendMessage({ type: "LIVE_VOICE_PUT", puts: [[key, val]], drops }).catch(() => {}));
}

function kvSaveRanges(k, force) {
  if (!k || !k.base) return;
  if (force) kvResolveLines(k);
  if (!k.rangesDirty && !k.linesDirty && !force) return;
  const ranges = LV.allRanges(k.ranges).map((r) => ({ from: Math.round(r.from), to: Math.round(r.to) }));
  const puts = [], pre = LV.prefix(k.base, k.target), at = new Date().toISOString();
  if (ranges.length && (k.rangesDirty || force)) puts.push([pre + ":ranges", { ranges, ms: 0, updatedAt: at }]);
  if (k.lines.length && (k.linesDirty || force)) puts.push([pre + ":lines", { lines: k.lines, ms: 0, updatedAt: at }]);
  k.rangesDirty = false; k.linesDirty = false; k.rangesSavedAt = Date.now();
  if (!puts.length) return;
  k.putQ = k.putQ.then(() => chrome.runtime.sendMessage({ type: "LIVE_VOICE_PUT", puts }).catch(() => {}));
}

// Opus at 24 kbit/s (about 11 MB an hour) through WebCodecs; raw PCM16 where the browser has no encoder.
async function kvEncode(f32) {
  if (kvOpusOk === null) {
    try { kvOpusOk = typeof AudioEncoder === "function" && !!(await AudioEncoder.isConfigSupported(OPUS)).supported; } catch { kvOpusOk = false; }
  }
  if (!kvOpusOk) {
    const i16 = new Int16Array(f32.length);
    for (let i = 0; i < f32.length; i++) { const x = Math.max(-1, Math.min(1, f32[i])); i16[i] = x < 0 ? x * 0x8000 : x * 0x7fff; }
    return { codec: "pcm16", sr: 24000, pk: [pcmToBase64(i16)] };
  }
  const pk = [];
  let err = null;
  const enc = new AudioEncoder({
    output: (chunk) => { const b = new Uint8Array(chunk.byteLength); chunk.copyTo(b); pk.push(bytesToBase64(b)); },
    error: (e) => { err = e; },
  });
  enc.configure(OPUS);
  enc.encode(new AudioData({ format: "f32", sampleRate: 24000, numberOfFrames: f32.length, numberOfChannels: 1, timestamp: 0, data: f32 }));
  await enc.flush();
  enc.close();
  if (err) throw err;
  return { codec: "opus", sr: 24000, pk };
}

async function kvDecode(val) {
  const ctx = ensureOut();
  if (val.codec === "pcm16") {
    const bytes = atob(val.pk[0] || ""), n = bytes.length >> 1;
    const buf = ctx.createBuffer(1, Math.max(1, n), val.sr || 24000), f = buf.getChannelData(0);
    for (let i = 0; i < n; i++) { let x = (bytes.charCodeAt(i * 2 + 1) << 8) | bytes.charCodeAt(i * 2); if (x >= 0x8000) x -= 0x10000; f[i] = x / 0x8000; }
    return buf;
  }
  const parts = [];
  let sr = val.sr || 24000, err = null, ts = 0;
  const dec = new AudioDecoder({
    output: (ad) => { const a = new Float32Array(ad.numberOfFrames); ad.copyTo(a, { planeIndex: 0, format: "f32-planar" }); sr = ad.sampleRate; parts.push(a); ad.close(); },
    error: (e) => { err = e; },
  });
  dec.configure({ codec: "opus", sampleRate: val.sr || 24000, numberOfChannels: 1 });
  for (const p of val.pk || []) {
    const bin = atob(p), b = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
    dec.decode(new EncodedAudioChunk({ type: "key", timestamp: ts, data: b }));
    ts += 20000; // 20 ms packets (the encoder's default frame)
  }
  await dec.flush();
  dec.close();
  if (err) throw err;
  const n = parts.reduce((a, x) => a + x.length, 0);
  const buf = ctx.createBuffer(1, Math.max(1, n), sr), f = buf.getChannelData(0);
  let o = 0; for (const x of parts) { f.set(x, o); o += x.length; }
  return buf;
}

function bytesToBase64(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

// Lab hook: put a sentence through the real encode → store path (tools/live-voice/seed.mjs).
globalThis.__svLiveVoice = {
  state: () => (kv ? { base: kv.base, covered: kv.covered, items: kv.items.length, ranges: LV.allRanges(kv.ranges), playing: [...kv.playing.keys()], ws: !!lvWs, shift: kv.shift, t: LV.videoAt(kv.hist, wallNow()) } : null),
  async seed(base, target, v, seconds, hz) {
    const n = Math.round(24000 * seconds), f = new Float32Array(n);
    for (let i = 0; i < n; i++) f[i] = 0.2 * Math.sin((2 * Math.PI * (hz || 440) * i) / 24000);
    const enc = await kvEncode(f);
    await chrome.runtime.sendMessage({ type: "LIVE_VOICE_PUT", puts: [[LV.keyOf(base, target, v), { ...enc, ms: Math.round(n / 24), v, how: "seed", text: "seed " + v, createdAt: new Date().toISOString() }]] });
    return enc.codec;
  },
  async seedLine(base, target, v, end, text, orig) {
    await chrome.runtime.sendMessage({ type: "LIVE_VOICE_PUT", puts: [[LV.prefix(base, target) + ":lines", { lines: [{ v, end, text, orig: orig || "" }], ms: 0 }]] });
  },
  async seedRange(base, target, from, to) {
    await chrome.runtime.sendMessage({ type: "LIVE_VOICE_PUT", puts: [[LV.prefix(base, target) + ":ranges", { ranges: [{ from, to }], ms: 0 }]] });
  },
};
