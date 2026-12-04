import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import "../../shared/sites.js";

const read = (p) => fs.readFileSync(new URL("../../" + p, import.meta.url), "utf8");
const html = read("welcome.html"), js = read("welcome.js"), bg = read("background.js"), popupHtml = read("popup.html"), popupJs = read("popup.js");
const manifest = JSON.parse(read("manifest.json"));
const S = globalThis.SV_SITES;

test("the guide has three steps: language, keys, open a video", () => {
  assert.ok(html.includes('href="styles/tokens.css"') && html.includes('href="styles/components.css"'));
  for (const id of ["step1", "step2", "step3", "langGrid", "langSearch", "next1", "next2", "otherEngine", "noKeyNote", "summary", "siteList", "tryYoutube", "doneBtn"])
    assert.ok(html.includes(`id="${id}"`), `#${id} missing`);
  for (const p of ["openai", "claude", "gemini"]) assert.ok(html.includes(`data-provider="${p}"`), p + " key card");
  assert.ok(html.indexOf('src="shared/langs.js"') < html.indexOf('src="welcome.js"') && html.indexOf('src="shared/sites.js"') < html.indexOf('src="welcome.js"'));
});

test("it writes the same storage keys the popup reads, and checks a key through the background", () => {
  assert.match(js, /storage\.local\.set\(\s*\{\s*targets:/);
  for (const k of ['store: "apiKey", msg: "VERIFY_KEY"', 'store: "anthropicKey", msg: "VERIFY_ANTHROPIC"', 'store: "geminiKey", msg: "VERIFY_GEMINI"']) assert.ok(js.includes(k), k);
  for (const k of ["apiKey", "anthropicKey", "geminiKey", "targets", "translationProvider", "keyChecks"]) assert.ok(popupJs.includes(k), "popup knows " + k);
  for (const m of ["VERIFY_KEY", "VERIFY_ANTHROPIC", "VERIFY_GEMINI"]) assert.ok(bg.includes('case "' + m + '"'), m);
  assert.ok(js.includes('translationProvider: "claude"'), "an Anthropic-only user gets Claude as the engine");
});

test("no step sends the user away before the last one, and no site is promised by hand", () => {
  // Opening YouTube used to sit on step 2 and left step 3 unseen in a background tab.
  const opens = [...js.matchAll(/chrome\.tabs\.create\(/g)];
  assert.equal(opens.length, 1);
  assert.ok(html.indexOf('id="tryYoutube"') > html.indexOf('id="step3"'));
  assert.ok(!/ARD/.test(html + js), "ARD was never supported");
  for (const [name] of S.ALL) assert.ok(!new RegExp(">\\s*(▶ )?" + name + "\\s*<").test(html), name + " is not typed into the page: it comes from the manifest");
  assert.ok(js.includes("SV_SITES.inPackage(chrome.runtime.getManifest())"));
});

test("it opens by itself on install only, and the popup can bring it back", () => {
  assert.match(bg, /reason\s*===\s*"install"\)\s*chrome\.tabs\.create\(\{\s*url:\s*chrome\.runtime\.getURL\("welcome\.html"\)/);
  assert.equal((popupHtml.match(/class="openWelcome/g) || []).length, 2, "one link in the setup card, one under the gear");
  assert.ok(popupJs.includes('document.querySelectorAll(".openWelcome")') && popupJs.includes('chrome.runtime.getURL("welcome.html")'));
  assert.ok(popupHtml.indexOf('src="shared/sites.js"') > 0 && popupHtml.indexOf('src="shared/sites.js"') < popupHtml.indexOf('src="popup.js"'));
});

test("the site list covers every site the manifest runs the overlay on, and nothing else", () => {
  const overlay = manifest.content_scripts.filter((c) => c.js.includes("content/common.js")).flatMap((c) => c.matches);
  // by host, the way the popup lights the chip of the tab's site (amazon.de is Prime Video, twitter.com is X)
  for (const m of overlay) { const host = m.replace(/^https:\/\/(\*\.)?/, "").split("/")[0]; assert.ok(S.ALL.some(([, re]) => re.test(host)), m + " has a name in shared/sites.js"); }
  assert.deepEqual(S.inPackage(manifest).map(([n]) => n), ["YouTube", "Netflix", "Prime Video", "ZDF", "DW", "Udemy", "X", "LinkedIn Learning"]);
  const store = { content_scripts: manifest.content_scripts.map((c) => ({ ...c, matches: c.matches.filter((m) => !/\/\/(\*\.)?x\.com|twitter|linkedin/.test(m)) })) };
  assert.deepEqual(S.inPackage(store).map(([n]) => n), ["YouTube", "Netflix", "Prime Video", "ZDF", "DW", "Udemy"]);
  assert.deepEqual(S.inPackage({}), []);
  const host = (h) => S.ALL.filter(([, re]) => re.test(h)).map(([n]) => n);
  assert.deepEqual(host("www.youtube.com"), ["YouTube"]);
  assert.deepEqual(host("notyoutube.com.evil.org"), []);
});

test("step 1 shows a sample line for every language it offers up front, and starts on the browser's language", () => {
  const popular = JSON.parse(js.match(/const POPULAR = (\[[^\]]+\])/)[1]);
  const demo = js.slice(js.indexOf("const DEMO = {"), js.indexOf("function renderDemo"));
  for (const code of popular) assert.match(demo, new RegExp("\\b" + code + ': "'), code + " has a sample line");
  assert.match(html, /id="demoOrig"/); assert.match(html, /id="demoTr" dir="auto"/);
  assert.match(js, /else chosen = browserLang\(\)/, "a stored language wins over the browser's");
  assert.doesNotMatch(html, /on every video/, "the language is what captions are translated into, not a promise that every video has them");
});

test("the keys step sorts keys by what they do, shows one translation engine, and has one way forward", () => {
  const step2 = html.slice(html.indexOf('id="step2"'), html.indexOf('id="step3"'));
  assert.ok(step2.indexOf("To read") < step2.indexOf('data-provider="openai"') && step2.indexOf('data-provider="gemini"') > step2.indexOf("To listen"));
  const fold = step2.slice(step2.indexOf("<details"), step2.indexOf("</details>"));
  assert.match(fold, /data-provider="claude"/); assert.doesNotMatch(fold, /data-provider="(openai|gemini)"/);
  assert.equal((step2.match(/class="btn-primary"/g) || []).length, 1); assert.doesNotMatch(step2, /id="skip2"/);
  assert.match(js, /if \(s\.anthropicKey\) \$\("otherEngine"\)\.open = true/, "a saved Anthropic key is shown");
  for (const p of ["openai", "claude", "gemini"]) assert.match(js, new RegExp(p + ": \\{[^}]*how: \"Get a key opens"), p + " tells a first-timer what to do");
});
