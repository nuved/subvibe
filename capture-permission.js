// Asks for the optional <all_urls> origin, the only grant besides activeTab that lets
// chrome.tabs.captureVisibleTab run when the click came from the page (an in-page button
// never grants activeTab, and chrome.action.openPopup() doesn't either; tried in Chrome 2026-11-15).
// permissions.request needs a click in an extension page, hence this tab.
const ALL = { origins: ["<all_urls>"] };
const out = document.getElementById("out"), ask = document.getElementById("ask"), drop = document.getElementById("drop");
const show = (has) => {
  ask.hidden = has; drop.hidden = !has;
  if (has) { out.className = "ok"; out.textContent = "✓ Allowed. Close this tab, go back to the video and press Frame + this chunk again."; }
};
chrome.permissions.contains(ALL).then(show, () => {});
ask.addEventListener("click", async () => {
  out.className = ""; out.textContent = "";
  let ok = false; try { ok = await chrome.permissions.request(ALL); } catch (e) { ok = false; }
  if (ok) show(true);
  else { out.className = "err"; out.textContent = "Not allowed. Nothing changed; ⌥⇧F on the video still works."; }
});
drop.addEventListener("click", async () => {
  try { await chrome.permissions.remove(ALL); } catch (e) {}
  out.className = ""; out.textContent = "Taken back. SubVibe screenshots a video again only after ⌥⇧F or a click on its icon.";
  ask.hidden = false; drop.hidden = true;
});
