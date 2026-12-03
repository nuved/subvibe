// skill.js — Video → Skill (skill.html?ids=<clip>,<clip>… or ?skill=<saved id>).
// Reads each clip's cached subtitle lines and pulls board frames out of its recording
// (SV_SKILLFRAMES on a fast muted playback), asks the chosen model for the ideas (one call per
// clip, pictures included), then one merge (name, description, repeats) and an optional copy in
// the user's language, and shows the skill as it will read. Download writes the folder as a
// .zip (SV_SKILL.files + SV_ZIP). Saved skills live in chrome.storage.local ("skill:<id>",
// listed in "skills") with the frames they use, so they outlive their clips.
// Spec: docs/superpowers/specs/2026-11-14-video-to-skill-design.md
(function () {
  const $ = (id) => document.getElementById(id);
  const K = window.SV_SKILL, F = window.SV_SKILLFRAMES;
  const send = (m) => new Promise((res) => chrome.runtime.sendMessage(m, (r) => res(chrome.runtime.lastError ? null : r)));
  const RTL = /^(fa|ar|he|ur|ps|yi)\b/;

  // ── IndexedDB (same DB/version as background.js) ──
  let dbP = null;
  function db() {
    if (!dbP) dbP = new Promise((resolve, reject) => {
      const req = indexedDB.open("copilot-subs", 5);
      req.onupgradeneeded = () => { const d = req.result; for (const s of ["tracks", "audio", "vocab", "shots", "clips"]) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s); };
      req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error);
    });
    return dbP;
  }
  const getClip = (id) => db().then((d) => new Promise((res, rej) => { const r = d.transaction("clips", "readonly").objectStore("clips").get(id); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));

  let toastT = null;
  function toast(t) { const el = $("toast"); el.textContent = t; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, 2800); }
  const langLabel = (c) => (window.svLangMeta ? window.svLangMeta(c)[1] : c);

  // ── a clip's lines (the same cache key the Clip editor reads) ──
  function clipBase(u0) {
    let u; try { u = new URL(u0); } catch (e) { return null; }
    const h = u.hostname.replace(/^www\./, "");
    let site = null;
    for (const [d, s] of [["youtube.com", "youtube"], ["youtu.be", "youtube"], ["dw.com", "dw"], ["zdf.de", "zdf"], ["udemy.com", "udemy"], ["primevideo.com", "prime"], ["netflix.com", "netflix"]]) if (h.endsWith(d)) { site = s; break; }
    if (!site && /amazon\./.test(h)) site = "prime";
    if (!site) return null;
    return site + ":" + (site === "youtube" ? "/watch?v=" + (u.searchParams.get("v") || "") : u.pathname);
  }
  async function linesOf(rec) {
    const base = clipBase(rec.url); if (!base) return [];
    const r = await send({ type: "CACHE_GET", key: base + ":auto:" + (rec.target || "") });
    const from = (rec.startSec || 0) * 1000, to = from + (rec.durationMs || 0);
    const out = [];
    for (const c of ((r && r.track && r.track.cues) || []).slice().sort((a, b) => a.startMs - b.startMs)) {
      if (!c || !(c.o || c.text) || c.startMs >= to || (c.endMs || c.startMs + 2500) <= from) continue;
      const o = String(c.o || c.text).replace(/\s+/g, " ").trim();
      if (out.length && out[out.length - 1].o === o) continue; // a sentence split over windows
      out.push({ ms: Math.max(0, c.startMs - from), o });
    }
    return out;
  }

  // ── board frames out of a recording: a muted playback at 8×, sampled every 500 ms of
  // video time; SV_SKILLFRAMES decides which samples are boards worth keeping ──
  function framesOf(blob, onFound) {
    return new Promise((resolve) => {
      const v = document.createElement("video"), src = URL.createObjectURL(blob);
      v.muted = true; v.playsInline = true; v.src = src;
      const sm = document.createElement("canvas"); sm.width = F.W; sm.height = F.H;
      const sctx = sm.getContext("2d", { willReadFrequently: true });
      const keep = F.detector(), out = [];
      let last = -1e9, done = false, lastTick = Date.now();
      const finish = () => { if (done) return; done = true; clearInterval(watch); try { v.pause(); } catch (e) {} URL.revokeObjectURL(src); resolve(out); };
      const watch = setInterval(() => { if (!document.hidden && Date.now() - lastTick > 15000) finish(); }, 2000);
      const grab = (ms) => {
        if (ms - last < 500) return;
        last = ms;
        try { sctx.drawImage(v, 0, 0, F.W, F.H); } catch (e) { return; }
        if (!keep(F.grey(sctx.getImageData(0, 0, F.W, F.H).data), ms)) return;
        const W = Math.min(960, v.videoWidth || 960), H = Math.round(W * (v.videoHeight || 540) / (v.videoWidth || 960));
        const big = document.createElement("canvas"); big.width = W; big.height = H;
        big.getContext("2d").drawImage(v, 0, 0, W, H);
        const url = big.toDataURL("image/jpeg", 0.82);
        out.push({ ms: Math.round(ms), url, data: url.split(",")[1] });
        if (onFound) onFound(out.length);
      };
      const tick = (now, meta) => { lastTick = Date.now(); grab(meta.mediaTime * 1000); if (!done && !v.ended) v.requestVideoFrameCallback(tick); };
      v.addEventListener("ended", finish);
      v.addEventListener("error", finish);
      v.addEventListener("loadeddata", () => {
        v.playbackRate = 8;
        if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(tick);
        else v.addEventListener("timeupdate", () => { lastTick = Date.now(); grab(v.currentTime * 1000); });
        v.play().catch(finish);
      });
      // a page in a background tab doesn't paint frames: carry on when it's visible again
      document.addEventListener("visibilitychange", () => { if (!document.hidden && !done) { lastTick = Date.now(); v.play().catch(() => {}); } });
    });
  }

  // ── state ──
  const params = new URLSearchParams(location.search);
  let skillId = params.get("skill") || "";
  let clips = [];     // [{ id, title, url, startSec, lines, frames: [{ ms, url, data }], thumb }]
  let skill = null;   // SV_SKILL.assemble's shape + frameData { "clip:ms": base64 }
  let userLang = "en", view = "orig", busy = false;

  function renderClips() {
    const ol = $("clips"); ol.textContent = "";
    clips.forEach((c, i) => {
      const li = document.createElement("li");
      const img = document.createElement("img"); img.alt = ""; if (c.thumb) img.src = c.thumb;
      const box = document.createElement("div");
      const t = document.createElement("div"); t.className = "t"; t.textContent = (i + 1) + ". " + (c.title || c.url || "clip"); t.title = c.title || "";
      const m = document.createElement("div"); m.className = "m";
      m.textContent = c.reading ? "reading… " + (c.frames ? c.frames.length : 0) + " frames" : (c.lines ? c.lines.length : 0) + " lines · " + (c.frames ? c.frames.length : 0) + " frames";
      box.append(t, m);
      li.append(img, box);
      if (!skill && clips.length > 1 && !busy) {
        const x = document.createElement("button"); x.className = "x"; x.textContent = "×"; x.title = "Leave this clip out";
        x.addEventListener("click", () => { clips.splice(i, 1); renderClips(); renderFrames(); estimate(); });
        li.appendChild(x);
      }
      ol.appendChild(li);
    });
  }
  function renderFrames() {
    const all = clips.flatMap((c, ci) => (c.frames || []).map((f) => ({ ...f, ci })));
    $("framesWrap").hidden = !all.length || !!skill;
    $("framesHead").textContent = "Board frames · " + all.length;
    const strip = $("frames"); strip.textContent = "";
    for (const f of all) {
      const fig = document.createElement("figure"); const img = document.createElement("img"); img.src = f.url; img.alt = "";
      const cap = document.createElement("figcaption"); cap.textContent = (clips.length > 1 ? (f.ci + 1) + " · " : "") + K.mmss(f.ms);
      fig.append(img, cap); strip.appendChild(fig);
    }
  }

  async function settings() {
    const s = await chrome.storage.local.get(["translationProvider", "claudeModel", "targets", "cliBridgeOk"]);
    const provider = s.translationProvider === "claude" || s.translationProvider === "claude-cli" ? s.translationProvider : "openai";
    return { provider, model: provider === "openai" ? "gpt-4o-mini" : String(s.claudeModel || "claude-sonnet-5-5"), target: (Array.isArray(s.targets) && s.targets[0]) || "en" };
  }

  // What writing it costs, said before it starts.
  async function estimate() {
    const st = await settings();
    const nLines = clips.reduce((a, c) => a + (c.lines || []).length, 0), nFrames = clips.reduce((a, c) => a + (c.frames || []).length, 0);
    const chars = clips.reduce((a, c) => a + (c.lines || []).reduce((b, l) => b + l.o.length, 0), 0);
    const calls = clips.length + 1 + ($("alsoTr").checked && !$("alsoRow").hidden ? 1 : 0);
    const inTok = clips.length * 1800 + nFrames * 700 + chars / 3.5 + 2500, outTok = clips.length * 2500 + 3500;
    const head = clips.length + (clips.length === 1 ? " clip · " : " clips · ") + nLines + " lines · " + nFrames + " board frames.";
    const who = st.provider === "claude-cli" ? "Claude Code (" + st.model.replace(/^claude-/, "") + ")" : st.provider === "claude" ? st.model.replace(/^claude-/, "Claude ") : "OpenAI " + st.model;
    const cost = st.provider === "claude-cli" ? "covered by your Claude subscription" : "about $" + window.SV_PRICING.estCost({ provider: st.provider === "claude" ? "claude" : "openai", model: st.model, inTok, outTok }).toFixed(2);
    $("estimate").textContent = head + " Writing it takes " + calls + " calls to " + who + ", " + cost + ".";
    const empty = !nLines && !nFrames;
    $("go").disabled = busy || !clips.length || empty || clips.some((c) => c.reading);
    if (!clips.some((c) => c.reading) && !nLines) $("clipsNote").textContent = nFrames ? "No cached subtitles for " + (clips.length > 1 ? "these clips" : "this clip") + ": the skill is written from the frames alone. For the speaker's words, turn SubVibe subtitles on while watching, then re-record." : "Nothing to read: no cached subtitles and no board frames. Turn SubVibe subtitles on while watching, then re-record.";
    else $("clipsNote").textContent = "";
  }

  function progress(frac, text) { $("prog").hidden = frac == null; $("progBar").style.width = Math.round((frac || 0) * 100) + "%"; if (text != null) $("status").textContent = text; }

  async function write() {
    if (busy || !clips.length) return;
    busy = true; $("go").disabled = true; renderClips();
    const st = await settings();
    let note = "";
    if (st.provider === "claude-cli") {
      const p = await send({ type: "CLI_PING" });
      const ver = parseInt(p && p.version, 10) || 0;
      if (ver && ver < 3) note = " Your Claude Code bridge is version " + ver + ": it can't read pictures, so equations come from the spoken lines only. Run the line in the popup (Keys → Claude Code) again to update it.";
    }
    const steps = clips.length + 2; let n = 0;
    const answers = [];
    for (let i = 0; i < clips.length; i++) {
      const c = clips[i];
      progress(n / steps, "Reading clip " + (i + 1) + " of " + clips.length + " · " + c.lines.length + " lines · " + c.frames.length + " frames…" + note);
      const r = await send({ type: "SKILL_CALL", step: "clip", clip: { title: c.title, url: c.url, lines: c.lines }, frames: c.frames.map((f) => ({ ms: f.ms, data: f.data })) });
      if (!r || !r.ok) return fail(r);
      answers.push(r.answer); n++;
    }
    progress(n / steps, "Naming it and dropping repeats…");
    const m = await send({ type: "SKILL_CALL", step: "merge", clips: clips.map((c, i) => ({ clip: i, title: c.title, ideas: ((answers[i] && answers[i].ideas) || []).map((x, k) => ({ idea: k, title: x.title, explain: String(x.explain || "").slice(0, 200) })) })) });
    if (!m || !m.ok) return fail(m);
    n++;
    skill = K.assemble(clips.map((c) => ({ title: c.title, url: c.url, startSec: c.startSec, lines: c.lines, frames: c.frames.map((f) => ({ ms: f.ms })) })), answers, m.answer);
    if (!skill.ideas.length && !skill.examples.length) { skill = null; return fail({ error: "The model found nothing these clips teach. A clip of someone explaining something works best." }); }
    const tr = userLang && skill.lang && userLang.split("-")[0] !== skill.lang.split("-")[0] && $("alsoTr").checked ? userLang : "";
    if (tr) {
      progress(n / steps, "Writing the " + langLabel(tr) + " copy…");
      const t = await send({ type: "SKILL_CALL", step: "translate", target: tr,
        ideas: skill.ideas.map((x) => ({ title: x.title, explain: x.explain, quotes: x.quotes.map((q) => q.text) })),
        examples: skill.examples.map((x) => ({ title: x.title, steps: x.steps })) });
      if (t && t.ok && t.answer && (t.answer.ideas || []).length === skill.ideas.length) skill.tr = { lang: tr, langName: langLabel(tr), ideas: t.answer.ideas, examples: t.answer.examples || [] };
      else toast("The " + langLabel(tr) + " copy didn't come out right; the skill is in the original only.");
    }
    // keep the frames the skill uses (they outlive the clips)
    skill.frameData = {};
    for (const x of skill.ideas.concat(skill.examples)) if (x.frame != null) { const f = clips[x.clip].frames.find((ff) => ff.ms === x.frame); if (f) skill.frameData[x.clip + ":" + x.frame] = f.data; }
    skill.clipIds = clips.map((c) => c.id);
    await save();
    busy = false; progress(null, "Written. Check the equations against the frames; click one to fix it." + note);
    render();
  }
  function fail(r) {
    busy = false; progress(null, "");
    const err = String((r && r.error) || "No answer from the extension. Reload this page and try again.");
    $("status").textContent = /key/i.test(err) ? err + " (open the SubVibe popup → Keys)" : "Couldn't write the skill: " + err;
    $("go").disabled = false; renderClips();
  }

  // ── saving: chrome.storage.local, one key per skill and an index for the Library ──
  let saveT = null;
  async function save() {
    if (!skill) return;
    if (!skillId) { skillId = "sk-" + Date.now().toString(36); history.replaceState(null, "", "?skill=" + skillId); }
    const rec = { ...skill, id: skillId, ts: Date.now(), clipMeta: clips.map((c) => ({ id: c.id, title: c.title, thumb: c.thumb || "", lines: (c.lines || []).length, frames: (c.frames || []).length })) };
    const { skills } = await chrome.storage.local.get("skills");
    const list = (Array.isArray(skills) ? skills : []).filter((s) => s && s.id !== skillId);
    list.unshift({ id: skillId, name: skill.name, ts: rec.ts, clips: clips.length, ideas: skill.ideas.length });
    await chrome.storage.local.set({ ["skill:" + skillId]: rec, skills: list });
  }
  const saveSoon = () => { clearTimeout(saveT); saveT = setTimeout(save, 500); };

  // ── the skill as it will read ──
  function frameSrc(clip, ms) { const d = skill.frameData && skill.frameData[clip + ":" + ms]; return d ? "data:image/jpeg;base64," + d : ""; }
  function eqInput(list, k) {
    const inp = document.createElement("input"); inp.className = "sk-eq"; inp.value = list[k]; inp.spellcheck = false; inp.dir = "ltr";
    inp.title = "LaTeX, as it goes into the skill. Fix a wrong symbol here.";
    inp.addEventListener("input", () => { list[k] = inp.value; saveSoon(); });
    return inp;
  }
  function render() {
    if (!skill) return;
    $("doc").hidden = false; $("framesWrap").hidden = true; $("make").hidden = true; $("how").hidden = false;
    $("dlZip").disabled = false;
    for (const s of document.querySelectorAll(".skname")) s.textContent = skill.name;
    $("stitle").textContent = skill.name;
    document.title = "SubVibe Skill · " + skill.name;
    $("name").value = skill.name; $("desc").value = skill.description; $("overview").textContent = skill.overview || "";
    $("tabs").hidden = !skill.tr;
    if (skill.tr) { $("tabOrig").textContent = langLabel(skill.lang) + " (original)"; $("tabTr").textContent = skill.tr.langName; }
    for (const b of $("tabs").querySelectorAll("button")) b.classList.toggle("on", b.dataset.t === view);
    const tr = view === "tr" && skill.tr ? skill.tr : null;
    const many = (skill.clipIds || []).length > 1 || (skill.clips || []).length > 1;
    const wrap = $("ideas"); wrap.textContent = ""; wrap.dir = tr && RTL.test(tr.lang) ? "rtl" : "auto";
    skill.ideas.forEach((idea, i) => {
      const t = tr && tr.ideas[i];
      const card = document.createElement("div"); card.className = "sk-idea";
      const body = document.createElement("div");
      const h = document.createElement("h4"); h.textContent = (i + 1) + ". " + (t ? t.title : idea.title);
      const p = document.createElement("p"); p.textContent = t ? t.explain : idea.explain;
      body.append(h, p);
      idea.quotes.forEach((q, k) => {
        const bq = document.createElement("div"); bq.className = "sk-q"; bq.dir = "auto";
        bq.append(document.createTextNode(q.text));
        const at = document.createElement("span"); at.className = "at"; at.textContent = (many ? "clip " + (idea.clip + 1) + " · " : "") + K.mmss(q.ms); bq.appendChild(at);
        if (t && t.quotes[k]) { const s = document.createElement("span"); s.className = "tr"; s.textContent = t.quotes[k]; bq.appendChild(s); }
        body.appendChild(bq);
      });
      idea.latex.forEach((_, k) => body.appendChild(eqInput(idea.latex, k)));
      card.appendChild(body);
      const src = idea.frame != null ? frameSrc(idea.clip, idea.frame) : "";
      if (src) { const fig = document.createElement("figure"); fig.style.margin = "0"; const img = document.createElement("img"); img.src = src; img.alt = ""; const cap = document.createElement("figcaption"); cap.textContent = (many ? "clip " + (idea.clip + 1) + " · " : "") + K.mmss(idea.frame); fig.append(img, cap); card.appendChild(fig); }
      else card.classList.add("noimg");
      wrap.appendChild(card);
    });
    const exw = $("examples"); exw.textContent = ""; exw.dir = wrap.dir;
    $("exHead").hidden = !skill.examples.length;
    skill.examples.forEach((ex, i) => {
      const t = tr && tr.examples[i];
      const card = document.createElement("div"); card.className = "sk-idea";
      const body = document.createElement("div");
      const h = document.createElement("h4"); h.textContent = (i + 1) + ". " + (t ? t.title : ex.title);
      const ol = document.createElement("ol"); ol.className = "sk-steps";
      for (const s of (t ? t.steps : ex.steps)) { const li = document.createElement("li"); li.textContent = s; ol.appendChild(li); }
      body.append(h, ol);
      ex.latex.forEach((_, k) => body.appendChild(eqInput(ex.latex, k)));
      card.appendChild(body);
      const src = ex.frame != null ? frameSrc(ex.clip, ex.frame) : "";
      if (src) { const img = document.createElement("img"); img.src = src; img.alt = ""; card.appendChild(img); } else card.classList.add("noimg");
      exw.appendChild(card);
    });
  }

  function download() {
    if (!skill) return;
    const enc = new TextEncoder();
    const b64 = (s) => { const bin = atob(s); const a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return a; };
    const entries = [];
    for (const f of K.files(skill)) {
      if (f.text != null) entries.push({ name: f.path, bytes: enc.encode(f.text) });
      else { const d = skill.frameData && skill.frameData[f.frame.clip + ":" + f.frame.ms]; if (d) entries.push({ name: f.path, bytes: b64(d) }); }
    }
    const blob = new Blob([window.SV_ZIP.build(entries)], { type: "application/zip" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = K.slug(skill.name) + ".zip";
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast("Saved " + a.download + ". Unzip it into ~/.claude/skills/");
  }

  $("go").addEventListener("click", write);
  $("dlZip").addEventListener("click", download);
  $("alsoTr").addEventListener("change", estimate);
  $("tabs").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; view = b.dataset.t; render(); });
  $("name").addEventListener("change", () => { if (!skill) return; skill.name = K.slug($("name").value); $("name").value = skill.name; for (const s of document.querySelectorAll(".skname")) s.textContent = skill.name; $("stitle").textContent = skill.name; save(); });
  $("desc").addEventListener("input", () => { if (!skill) return; skill.description = $("desc").value.replace(/\s+/g, " "); saveSoon(); });

  async function boot() {
    userLang = (await settings()).target;
    if (skillId) {
      const got = await chrome.storage.local.get("skill:" + skillId);
      const rec = got["skill:" + skillId];
      if (!rec) { $("empty").hidden = false; $("empty").textContent = "This skill isn't here any more."; $("make").hidden = true; return; }
      skill = rec;
      clips = (rec.clipMeta || []).map((c) => ({ id: c.id, title: c.title, thumb: c.thumb, lines: new Array(c.lines || 0), frames: new Array(c.frames || 0) }));
      renderClips(); render();
      return;
    }
    const ids = (params.get("ids") || "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 12);
    if (!ids.length) { $("empty").hidden = false; $("empty").textContent = "Open a clip in the Clip editor and press Make a skill, or tick a few clips there."; $("make").hidden = true; return; }
    for (const id of ids) {
      let rec = null; try { rec = await getClip(id); } catch (e) {}
      if (rec && rec.blob instanceof Blob) clips.push({ id, rec, title: rec.title || rec.host || "clip", url: rec.url || "", startSec: rec.startSec || 0, lines: [], frames: [], reading: true });
    }
    if (!clips.length) { $("empty").hidden = false; $("empty").textContent = "Those clips aren't here any more."; $("make").hidden = true; return; }
    $("stitle").textContent = clips.length === 1 ? clips[0].title : clips.length + " clips";
    renderClips();
    // The video's language is known only after the first call: the box is offered, and skipped then if they match.
    $("alsoRow").hidden = !userLang;
    $("alsoLbl").textContent = "Also write it in " + langLabel(userLang) + " (skipped when the video is already in " + langLabel(userLang) + ")";
    estimate();
    for (const c of clips) {
      c.lines = await linesOf(c.rec);
      c.frames = await framesOf(c.rec.blob, (k) => renderClipsSoon(k, c));
      c.thumb = c.frames[0] ? c.frames[0].url : await thumbOf(c.rec.blob);
      c.reading = false;
      renderClips(); renderFrames(); estimate();
    }
  }
  function renderClipsSoon(k, c) { const m = $("clips").children[clips.indexOf(c)]; if (m) { const el = m.querySelector(".m"); if (el) el.textContent = "reading… " + k + " frames"; } }
  function thumbOf(blob) {
    return new Promise((res) => {
      const tv = document.createElement("video"); tv.muted = true; tv.src = URL.createObjectURL(blob);
      tv.addEventListener("loadeddata", () => { tv.currentTime = 0.5; });
      tv.addEventListener("seeked", () => { const cv = document.createElement("canvas"); cv.width = 128; cv.height = 72; try { cv.getContext("2d").drawImage(tv, 0, 0, 128, 72); res(cv.toDataURL("image/jpeg", 0.6)); } catch (e) { res(""); } URL.revokeObjectURL(tv.src); });
      tv.addEventListener("error", () => res(""));
      setTimeout(() => res(""), 5000);
    });
  }

  window.__svSkillDebug = { get skill() { return skill; }, get clips() { return clips; }, framesOf, files: () => skill && K.files(skill) }; // verification hook (extension page only)
  boot().catch((e) => { console.error("[SubVibe skill] boot failed", e); $("empty").hidden = false; $("empty").textContent = "Couldn't open the clips: " + (e && e.message || e); });
})();
