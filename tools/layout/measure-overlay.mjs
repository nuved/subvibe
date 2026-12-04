// Reads (never changes) where SubVibe's lines sit on the video in a browser that offers a debugging port: box, font, size, distance from the video's centre and bottom.
//   node tools/layout/measure-overlay.mjs [port=9222] [--watch <part of the tab's URL> [times=6] [everyMs=2000]]
// Looks only at tabs on video pages, attaches to one tab at a time, evaluates one read-only expression and detaches:
// no click, no reload, no navigation. --watch samples the lines of one tab over time (text, width, height, distance from
// the bottom) to see them grow, wrap or jump. The operator's Brave offers the port only when started with
// --remote-debugging-port=9222; never start or restart his browser without his word.
const argv = process.argv.slice(2);
const wi = argv.indexOf("--watch"); const watch = wi >= 0 ? argv.splice(wi, 4).slice(1) : null;
const port = argv[0] || "9222";
const tabs = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json())
  .filter((t) => t.type === "page" && /youtube\.com\/(watch|shorts|live)|netflix\.com\/watch|primevideo|amazon\.[a-z.]+\/gp\/video|zdf\.de|dw\.com|udemy\.com|x\.com\/.+\/status|linkedin\.com\/learning/.test(t.url));
if (!tabs.length) { console.log("no video tab open"); process.exit(0); }
if (watch) {
  const [part, n = "6", every = "2000"] = watch;
  const t = tabs.find((t) => t.url.includes(part));
  if (!t) { console.log("no video tab with " + part + " in its address"); process.exit(0); }
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  let id = 0; const pend = new Map();
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (pend.has(d.id)) { pend.get(d.id)(d.result?.result?.value); pend.delete(d.id); } };
  const ev = (expression) => new Promise((r) => { pend.set(++id, r); ws.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression, returnByValue: true } })); });
  const WATCH = `(() => { const v = [...document.querySelectorAll("video")].sort((a, b) => b.clientWidth - a.clientWidth)[0]; if (!v) return null; const vb = v.getBoundingClientRect();
    return { t: Math.round(v.currentTime * 10) / 10, lines: [...document.querySelectorAll("#copilot-subs .copilot-subs__line")].map((l) => { const b = l.getBoundingClientRect(); return { k: l.dataset.csKey || "", shown: getComputedStyle(l).display !== "none", x: Math.round(b.left - vb.left), r: Math.round(b.right - vb.left), w: Math.round(b.width), h: Math.round(b.height), fromBottom: Math.round(vb.bottom - b.bottom), text: l.textContent }; }) }; })()`;
  for (let i = 0; i < +n; i++) {
    const r = await ev(WATCH);
    if (!r) { console.log("no video in the tab"); break; }
    console.log("t=" + r.t);
    for (const l of r.lines) console.log("   " + l.k.padEnd(8) + (l.shown ? "" : "(hidden) ") + "x " + l.x + " to " + l.r + ", " + l.w + "x" + l.h + ", " + l.fromBottom + " above the bottom  " + l.text);
    await new Promise((r) => setTimeout(r, +every));
  }
  ws.close(); process.exit(0);
}
const EXPR = `(() => {
  const r1 = (n) => Math.round(n * 10) / 10;
  const box = (e) => { const r = e.getBoundingClientRect(); return { x: r1(r.left), y: r1(r.top), w: r1(r.width), h: r1(r.height) }; };
  const o = document.getElementById("copilot-subs");
  const vids = [...document.querySelectorAll("video")].map((v) => ({ v, a: v.getBoundingClientRect().width * v.getBoundingClientRect().height })).sort((a, b) => b.a - a.a);
  const v = vids[0] && vids[0].v;
  const out = { visible: document.visibilityState, win: { w: innerWidth, h: innerHeight }, video: v ? { ...box(v), paused: v.paused, t: r1(v.currentTime) } : null, overlay: null, lines: [], status: null };
  if (!o) return out;
  const ocs = getComputedStyle(o);
  out.overlay = { ...box(o), cls: o.className, position: ocs.position, vars: Object.fromEntries(["--cs-font", "--cs-font-family", "--cs-weight", "--cs-color", "--cs-bg", "--cs-shadow", "--cs-pad", "--cs-radius"].map((k) => [k, o.style.getPropertyValue(k).slice(0, 90)])) };
  const vb = v ? v.getBoundingClientRect() : null;
  for (const ln of o.querySelectorAll(".copilot-subs__line")) {
    const cs = getComputedStyle(ln), b = box(ln);
    out.lines.push({ key: ln.dataset.csKey || "", cls: ln.className.replace("copilot-subs__line", "").trim(), shown: cs.display !== "none" && b.w > 0, ...b,
      centreOffVideo: vb && b.w ? r1(b.x + b.w / 2 - (vb.left + vb.width / 2)) : null, fromVideoBottom: vb && b.w ? r1(vb.bottom - (b.y + b.h)) : null,
      font: cs.fontFamily.slice(0, 60), size: cs.fontSize, weight: cs.fontWeight, color: cs.color, bg: cs.backgroundColor, shadow: cs.textShadow.slice(0, 80), align: cs.textAlign, dir: ln.dir, inlineLeft: ln.style.left, inlineTop: ln.style.top,
      text: (ln.textContent || "").slice(0, 70) });
  }
  const st = o.querySelector(".copilot-subs__status"); if (st) out.status = { ...box(st), text: (st.textContent || "").slice(0, 80), shown: getComputedStyle(st).display !== "none" };
  return out;
})()`;
for (const t of tabs) {
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  const res = await new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ error: "no answer in 4 s" }), 4000);
    ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression: EXPR, returnByValue: true } }));
    ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id === 1) { clearTimeout(timer); resolve(d.result && d.result.result ? d.result.result.value : d); } };
    ws.onerror = () => { clearTimeout(timer); resolve({ error: "could not attach" }); };
  });
  ws.close();
  console.log("\n== " + t.title.slice(0, 60) + "  " + t.url.slice(0, 70));
  console.log(JSON.stringify(res, null, 1));
}
