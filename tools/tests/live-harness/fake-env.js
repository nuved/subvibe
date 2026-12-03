// Fake environment for offscreen-live.js: chrome stub, scripted WebSocket,
// oscillator getUserMedia. Loaded BEFORE the module under test.
(function () {
  const sent = [];        // chrome.runtime.sendMessage payloads from the module
  const listeners = [];   // the module's onMessage registrations

  window.chrome = {
    runtime: {
      id: "harness",
      getURL: (p) => new URL("../../../" + p, location.href).href, // the PCM worklet (offscreen-live-worklet.js)
      onMessage: { addListener: (fn) => listeners.push(fn) },
      sendMessage: (m) => { sent.push(m); },
    },
    storage: { local: { get: async () => ({ geminiKey: "FAKE-KEY" }) } },
  };

  // 200ms of 440Hz sine as 24kHz PCM16 base64 — the "translated speech" payload.
  function sinePcmBase64(ms, rate) {
    const n = Math.round((ms / 1000) * rate);
    const i16 = new Int16Array(n);
    for (let i = 0; i < n; i++) i16[i] = Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 12000);
    const bytes = new Uint8Array(i16.buffer);
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }

  class FakeWS {
    constructor(url) {
      FakeWS.instances.push(this);
      this.url = url;
      this.readyState = 0;
      this.frames = [];       // everything the module sends
      this.closed = false;
      setTimeout(() => { this.readyState = FakeWS.OPEN; this.onopen && this.onopen(); }, 10);
    }
    send(data) {
      const msg = JSON.parse(data);
      this.frames.push(msg);
      if (msg.setup) {
        // window.__fake.refuse = a model id this "server" closes on at setup, the way Google
        // does for an id the key can't use (close code + reason, no setupComplete).
        // window.__fake.refuseNote: this "server" closes on any setup that carries a systemInstruction.
        if (window.__fake.refuseNote && msg.setup.systemInstruction) {
          setTimeout(() => { this.closed = true; this.readyState = FakeWS.CLOSED; this.onclose && this.onclose({ code: 1007, reason: "Invalid JSON payload received. Unknown name \"systemInstruction\" at 'setup'" }); }, 10);
          return;
        }
        if (window.__fake.refuse && msg.setup.model === "models/" + window.__fake.refuse) {
          setTimeout(() => { this.closed = true; this.readyState = FakeWS.CLOSED; this.onclose && this.onclose({ code: 1008, reason: msg.setup.model + " is not found for API version v1beta" }); }, 10);
          return;
        }
        setTimeout(() => this._recv({ setupComplete: {} }), 10);
      } else if (msg.realtimeInput && !this._replied) {
        this._replied = true; // one scripted turn per session
        setTimeout(() => {
          // Deliberately pathological shapes — the module must dedupe all three:
          // German = OVERLAPPING fragments; Persian = CUMULATIVE snapshots where
          // the third message REVISES earlier words (no startsWith, no overlap —
          // the exact case that duplicated text in the operator's real test).
          this._recv({ serverContent: { inputTranscription: { text: "Guten Morgen, " } } });
          this._recv({ serverContent: { inputTranscription: { text: "Morgen, wie geht " }, outputTranscription: { text: "صبح " } } });
          this._recv({ serverContent: { outputTranscription: { text: "صبح بخیر حالت" } } });
          this._recv({ serverContent: { inputTranscription: { text: "wie geht es dir?" }, outputTranscription: { text: "صبح بخیر، حالت چطوره؟" }, modelTurn: { parts: [{ inlineData: { mimeType: "audio/pcm;rate=24000", data: sinePcmBase64(200, 24000) } }] } } });
          this._recv({ serverContent: { turnComplete: true } });
        }, 30);
      }
    }
    _recv(obj) { this.onmessage && this.onmessage({ data: JSON.stringify(obj) }); }
    close() { this.closed = true; this.readyState = FakeWS.CLOSED; this.onclose && this.onclose(); }
  }
  FakeWS.OPEN = 1; FakeWS.CLOSED = 3;
  FakeWS.instances = [];
  window.WebSocket = FakeWS;

  // getUserMedia → a real MediaStream from an oscillator (no mic permission needed).
  navigator.mediaDevices.getUserMedia = async () => {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const dest = ctx.createMediaStreamDestination();
    osc.connect(dest);
    osc.start();
    window.__oscCtx = ctx;
    return dest.stream;
  };

  window.__fake = {
    sent, listeners,
    dispatch: (msg) => listeners.forEach((fn) => fn(msg)),
    ws: () => FakeWS.instances[FakeWS.instances.length - 1],
    wsCount: () => FakeWS.instances.length,
    all: () => FakeWS.instances.slice(),
    refuse: "", // a model id the fake server closes on at setup
    refuseNote: false, // close on a setup that carries a systemInstruction
  };
})();
