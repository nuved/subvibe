// The setup guide: language → keys → open a video. It opens by itself once, on install
// (background.js), and again from the popup ("Setup guide", shared with the Finish-setup card),
// so it always starts from what is already stored instead of assuming a first run.
// Storage contract, the same keys popup.js reads and writes: targets: [code], apiKey,
// anthropicKey, geminiKey, translationProvider; a key Check is the background's VERIFY_*
// (one real call, its plain-words answer kept in keyChecks for the popup's dots).
// NOTE: SV_LANGS entries are TUPLES [code, name, flag] (shared/langs.js), not objects.
const $ = (id) => document.getElementById(id);
const LANGS = window.SV_LANGS;
const langName = (code) => (LANGS.find(([c]) => c === code) || [])[1] || code;
const PROVIDERS = {
  // how: what an empty card says, for someone who has never made a key
  openai: { store: "apiKey", msg: "VERIFY_KEY", works: "Works: subtitles will be translated with this key.", how: "Get a key opens OpenAI: sign in, create a secret key, copy it, paste it here." },
  claude: { store: "anthropicKey", msg: "VERIFY_ANTHROPIC", works: "Works: subtitles will be translated with this key.", how: "Get a key opens Anthropic's console: create a key, copy it, paste it here." },
  gemini: { store: "geminiKey", msg: "VERIFY_GEMINI", works: "Works: Live voice is ready.", how: "Get a key opens Google AI Studio: sign in with your Google account, create a key, paste it here. The key is free and you need no card. Google lets you use the live voice for free up to a certain amount. If you turn on billing at Google, it costs about 4 cents a minute." },
};
let chosen = "en"; // popup.js's default until something else is stored or picked

// A first visit starts on the reader's own language: the first one the browser lists that isn't
// English (someone who lists Persian next to English reads Persian), else English.
function browserLang() {
  const has = (c) => LANGS.some(([code]) => code === c);
  const list = (navigator.languages || [navigator.language || "en"]).map((l) => String(l).toLowerCase().split("-")[0]).filter(has);
  return list.find((c) => c !== "en") || list[0] || "en";
}

// Step 1's sample: one sentence as it sits on a video, the spoken line small and the chosen
// language large. Written by hand (no key exists yet); a language without a line says so in words.
const DEMO = {
  en: "I'll explain everything tomorrow.", de: "Ich erkläre dir morgen alles.", es: "Mañana te lo explico todo.",
  fr: "Je t'expliquerai tout demain.", ru: "Завтра я всё объясню.", uk: "Завтра я все поясню.",
  tr: "Yarın sana her şeyi anlatacağım.", ar: "سأشرح لك كل شيء غدًا.", fa: "فردا همه‌چیز را برایت توضیح می‌دهم.",
  hi: "मैं कल तुम्हें सब कुछ समझा दूँगा।",
};
function renderDemo() {
  $("demoOrig").textContent = DEMO[chosen === "en" ? "de" : "en"]; // the video speaks another language than the reader's
  $("demoTr").textContent = DEMO[chosen] || "Every line, in " + langName(chosen) + ".";
}

const POPULAR = ["fa", "de", "en", "tr", "ar", "es", "fr", "uk", "ru", "hi"];
function renderGrid(q) {
  renderDemo();
  const list = (q
    ? LANGS.filter(([code, name]) => name.toLowerCase().includes(q.toLowerCase()) || code === q.toLowerCase())
    : LANGS.filter(([code]) => POPULAR.includes(code) || code === chosen)
  ).slice(0, 24);
  $("langGrid").replaceChildren(...list.map(([code, name, flag]) => {
    const b = document.createElement("button");
    b.className = "chip" + (chosen === code ? " on" : "");
    b.innerHTML = `<span class="fl">${flag || ""}</span> ${name}`;
    b.addEventListener("click", () => {
      chosen = code;
      chrome.storage.local.set({ targets: [chosen] });
      renderGrid($("langSearch").value);
    });
    return b;
  }));
}
$("langSearch").addEventListener("input", (e) => renderGrid(e.target.value));

// ── Keys: typed keys are saved as the popup saves them; Check asks the provider for real ──
const card = (p) => document.querySelector(`.keycard[data-provider="${p}"]`);
const say = (p, text, cls) => { const m = card(p).querySelector(".keymsg"); m.textContent = text; m.className = "keymsg" + (cls ? " " + cls : ""); };
async function check(p) {
  const key = card(p).querySelector("input").value.trim();
  if (!key) { say(p, "Paste your key first.", "err"); return; }
  clearTimeout(unsaved.get(p)); unsaved.delete(p);
  await chrome.storage.local.set({ [PROVIDERS[p].store]: key });
  say(p, "Checking…");
  const r = await chrome.runtime.sendMessage({ type: PROVIDERS[p].msg, apiKey: key }).catch(() => null);
  if (!r) { say(p, "SubVibe's background didn't answer. Reload the extension and try again.", "err"); return; }
  if (r.ok) {
    say(p, PROVIDERS[p].works + " ✓", "ok");
    await pickEngine();
  } else say(p, r.message || "This key didn't work.", "err");
}
// Typing saves after 400 ms; leaving the step or closing the guide saves at once, so a key
// pasted and followed straight by "Continue" or "Close" is neither lost nor missing from the summary.
const unsaved = new Map(); // provider → pending timer
const saveNow = async () => {
  const out = {};
  for (const [p, t] of unsaved) { clearTimeout(t); out[PROVIDERS[p].store] = card(p).querySelector("input").value.trim(); }
  unsaved.clear();
  if (Object.keys(out).length) await chrome.storage.local.set(out);
  await pickEngine();
};
// The popup never switches the engine by itself. If the selected one (OpenAI by default) has no
// key and the other has, nothing would translate: select the one that has a key.
async function pickEngine() {
  const s = await chrome.storage.local.get(["apiKey", "anthropicKey", "translationProvider"]);
  if (s.translationProvider === "claude-cli") return;
  const sel = s.translationProvider === "claude" ? "claude" : "openai";
  if (sel === "openai" && !s.apiKey && s.anthropicKey) await chrome.storage.local.set({ translationProvider: "claude" });
  if (sel === "claude" && !s.anthropicKey && s.apiKey) await chrome.storage.local.set({ translationProvider: "openai" });
}
for (const p of Object.keys(PROVIDERS)) {
  const input = card(p).querySelector("input");
  input.addEventListener("input", () => { clearTimeout(unsaved.get(p)); say(p, ""); unsaved.set(p, setTimeout(saveNow, 400)); });
  input.addEventListener("change", saveNow);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") check(p); });
  card(p).querySelector("button").addEventListener("click", () => check(p));
}

// ── The last step says what is set up, in the words of what the user will see ──
async function renderSummary() {
  const s = await chrome.storage.local.get(["apiKey", "anthropicKey", "geminiKey", "translationProvider", "keyChecks"]);
  // A key that failed its last Check is not "set up": none | bad | ok (ok also covers "saved, not checked").
  const state = (p) => { const key = s[PROVIDERS[p].store], c = (s.keyChecks || {})[p]; return !key ? "none" : c && c.tail === key.slice(-4) && !c.ok ? "bad" : "ok"; };
  const NAME = { openai: "OpenAI", claude: "Anthropic", gemini: "Google" };
  // Only the selected engine translates (saveNow → pickEngine has already moved it to a key that exists).
  const sel = s.translationProvider === "claude" ? "claude" : "openai";
  const good = state(sel) === "ok" ? sel : "", bad = state(sel) === "bad" ? sel : "";
  const into = `Subtitles translated into ${langName(chosen)}`;
  const rows = [
    [true, "Styled captions in the video's own language (no key needed)"],
    s.translationProvider === "claude-cli" ? [true, `${into}, through Claude Code`]
      : good ? [true, `${into}, with your ${NAME[good]} key`]
      : bad ? [false, `${into}: the ${NAME[bad]} key didn't pass its check (← Keys shows why)`]
      : [false, `${into}: add an OpenAI or Anthropic key`],
    state("gemini") === "ok" ? [true, "Live voice, with your Google key"]
      : state("gemini") === "bad" ? [false, "Live voice: the Google key didn't pass its check (← Keys shows why)"]
      : [false, "Live voice: add a Google Gemini key"],
  ];
  $("summary").replaceChildren(...rows.map(([ok, text]) => {
    const d = document.createElement("div"); d.className = "check-row";
    const m = document.createElement("span"); m.className = ok ? "ok" : "todo"; m.textContent = ok ? "✓" : "○";
    d.append(m, " " + text); return d;
  }));
}
$("siteList").replaceChildren(...SV_SITES.inPackage(chrome.runtime.getManifest()).map(([name]) => { const s = document.createElement("span"); s.textContent = name; return s; }));

async function goto(n) {
  await saveNow();
  for (const s of [1, 2, 3]) $("step" + s).hidden = s !== n;
  document.querySelectorAll(".stepdots i").forEach((d) => d.classList.toggle("on", +d.dataset.dot <= n));
  if (n === 3) renderSummary();
  window.scrollTo(0, 0);
}
// A tab opened by the extension can't always window.close() itself; removing the tab always works.
const closeGuide = async () => { await saveNow(); chrome.tabs.getCurrent((t) => { if (t && t.id != null) chrome.tabs.remove(t.id); else window.close(); }); };
$("next1").addEventListener("click", () => { chrome.storage.local.set({ targets: [chosen] }); goto(2); });
$("next2").addEventListener("click", () => goto(3));
// One way forward: the button says what continuing means while no key is in any field.
function keysEntered() {
  const any = Object.keys(PROVIDERS).some((p) => card(p).querySelector("input").value.trim());
  $("next2").textContent = any ? "Continue →" : "Continue without a key →";
  $("noKeyNote").hidden = any;
}
$("step2").addEventListener("input", keysEntered);
for (const b of document.querySelectorAll("[data-back]")) b.addEventListener("click", () => goto(+b.dataset.back));
// Opening a video is the LAST thing the guide does, so nothing is left unseen behind it.
$("tryYoutube").addEventListener("click", () => { chrome.tabs.create({ url: "https://www.youtube.com" }); closeGuide(); });
$("doneBtn").addEventListener("click", closeGuide);

(async () => {
  const s = await chrome.storage.local.get(["targets", "apiKey", "anthropicKey", "geminiKey", "keyChecks"]);
  if (Array.isArray(s.targets) && s.targets[0]) chosen = s.targets[0]; else chosen = browserLang();
  renderGrid("");
  for (const [p, cfg] of Object.entries(PROVIDERS)) if (!s[cfg.store]) say(p, cfg.how);
  if (s.anthropicKey) $("otherEngine").open = true; // a saved Anthropic key is never hidden behind the fold
  for (const [p, cfg] of Object.entries(PROVIDERS)) if (s[cfg.store]) {
    card(p).querySelector("input").value = s[cfg.store];
    const c = (s.keyChecks || {})[p], mine = c && c.tail === s[cfg.store].slice(-4);
    if (mine && c.ok) say(p, cfg.works + " ✓", "ok"); else if (mine) say(p, c.message || "This key didn't work.", "err"); else say(p, "A key is saved. Check tests it.");
  }
  keysEntered();
  if (location.hash === "#keys") goto(2);
})();
