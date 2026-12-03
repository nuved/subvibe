# SubVibe — AI subtitles for streaming video

[![Chrome Web Store](https://img.shields.io/chrome-web-store/v/lmlnalcdaojhipggkcgdpibobbolbfne?label=Chrome%20Web%20Store&color=4F46E5)](https://chromewebstore.google.com/detail/lmlnalcdaojhipggkcgdpibobbolbfne)

Overlay **AI-translated subtitles** on streaming video, in your language — pre-translated
*ahead* of the playhead so there's no lag, perfectly synced to playback, and **cached
locally** so re-watching costs nothing. Or **hear it translated aloud, live**, in your language.

**Supported:** YouTube · Netflix · ZDF · Deutsche Welle · Amazon Prime Video · Udemy · X · LinkedIn Learning

## Features
- **Pre-translated ahead** of the playhead — grabs the whole caption track up front and
  translates the upcoming lines before you reach them. A toolbar badge shows how far ahead
  it's ready.
- **Perfect sync** — cues are keyed to the exact playback time; scrub, pause, rewatch — they follow.
- **Live Translate** — hear the video in your language *as it plays*, in real time, powered by
  Google Gemini. Keeps the original speaker's own voice; 70+ languages; one click, no microphone.
- **Style the original, free** — apply your style and the karaoke highlight to the video's *own*
  captions, with no translation and no cost (also handy just to resync captions to the picture).
- **Cached & free on replay** — generated once, stored locally (IndexedDB); replays cost nothing.
- **Dual subtitles** — show the translation, the original line, or both stacked (great for learning).
- **Karaoke highlight** — words light up as they're spoken; word-exact on auto-captions,
  closely estimated elsewhere.
- **60+ subtitle languages** (70+ for Live Translate), right-to-left support (Persian, Arabic,
  Hebrew, Urdu) + a bundled Persian font.
- **Per-video settings** — language(s), position (drag each line), size, and a sync nudge,
  remembered per video.
- **Style presets & custom looks** — Classic, YouTube, TikTok, Pill, Snapchat, Cinema and
  Minimal presets, plus custom font, text color, background color/opacity, outline/shadow —
  and a free size slider.
- **Translated screenshots** — right-click any page → *Screenshot with SubVibe*: the visible area, the
  full page, a dragged region or one element, with the page's own text in your language (the site's
  fonts and layout, right-to-left handled). Edit a translation and re-shoot, add a clean frame, then
  download, copy or share; shots stay on your device.
- **Bring your own key (BYOK)** — uses *your* OpenAI, Anthropic, or Google key, stored only on
  your device. **No SubVibe servers, no accounts, no ads, no tracking.**

## Install
**From the Chrome Web Store:**
👉 **[Install SubVibe](https://chromewebstore.google.com/detail/lmlnalcdaojhipggkcgdpibobbolbfne)** — then click the icon, add your API key, and pick your language.

The store version is the simple one: subtitles, styles, Live voice, Film mode and the Library.

**From source (everything, see [Two editions](#two-editions)):**
1. `chrome://extensions` → enable **Developer mode**.
2. **Load unpacked** → select this folder.
3. Click the icon → paste your API key (OpenAI, Anthropic, or Google), pick your language(s).

**Firefox (experimental):** `./build.sh --firefox` builds a Firefox package (same source,
two manifest tweaks). Load it via `about:debugging#/runtime/this-firefox` → **Load Temporary
Add-on** — an AMO listing is planned, which Firefox needs for permanent installs. The live
audio features are Chrome-only (Firefox has no offscreen API).

### On Android?
Chrome for Android can't run extensions — no extension can work there. What does work:
- **Firefox for Android** (planned, via the AMO listing): realistic on DRM-free sites —
  ZDF, DW, Udemy, and YouTube in "Request desktop site" mode. Netflix and Prime Video
  don't allow mobile-browser playback at all (app-only DRM), on any browser.
- **Chromium browsers with extension support** (Quetta, Lemur, Edge Canary) can install
  the normal Chrome build today — same site caveats as above.

## Use
1. Play a video (turn the player's own captions **on** once, so SubVibe can read the track).
2. Subtitles appear over the player, pre-translating ahead — or start **Live Translate** from the
   popup's Dub tab to hear it spoken in your language.
3. Re-watch anytime — it replays from cache, free (DevTools ▸ Network shows no provider calls).

## Privacy & BYOK
SubVibe has **no servers of its own.** Your API key (OpenAI, Anthropic, or Google) is stored
locally and used to call that provider **directly from your browser**; only the video's caption
or audio text is sent there, to translate it. Nothing else leaves your device.
→ **[Privacy policy](https://nimanou.com/subvibe/privacy)**

## Open source & verifiable builds
SubVibe has **no build step** — it's vanilla JS/HTML/CSS, nothing minified or bundled. **The
files in this repo are exactly what ships and runs.**

**Reproduce the published packages** from source:
```bash
./build.sh --store   # → subvibe-store-v<version>.zip, the zip uploaded to the Chrome Web Store
./build.sh           # → subvibe-v<version>.zip, the full edition attached to the GitHub release
```

**Verify the published extension matches this source:**
1. Chrome installs extensions *unpacked* at `…/Chrome/Default/Extensions/<id>/<version>/`.
2. `diff -r` that folder against this repo at the matching release tag (e.g. `v1330.2.0`).
3. For a store install two files differ, and `build.sh` shows both changes in full: `manifest.json`
   (fewer permissions and sites) and one word in `shared/edition.js` (`"full"` → `"store"`).
   Everything else is identical, and because nothing is minified, the diff is human-readable.

## Two editions
One codebase, two packages.

| | Chrome Web Store | GitHub (zip or this folder) |
|---|---|---|
| Subtitles, styles, Live voice, Film mode, Library | yes | yes |
| Sites | YouTube, Netflix, Prime Video, ZDF, DW, Udemy | those, plus X and LinkedIn Learning |
| Story board, tips, cast photos, shared tips | no | yes |
| Learn tab, word cards, level underlines | no | yes |
| Shot, Clip, Video to Skill, Simplify | no | yes |
| Claude Code bridge | no | yes |

The store edition asks for exactly the permissions and sites version 1330.2 had, so updating it
never asks anyone to accept something new. The extras need more (starting a program on your
computer for Claude Code, screenshots, more sites), are newer, and are less tested: to use them,
download the zip from the [latest release](https://github.com/nuved/subvibe/releases/latest) and
load it as above. `shared/edition.js` lists what each edition leaves out.

> Note: the `.crx` Google *serves* is re-signed/re-packaged, so it isn't byte-identical to the
> upload — but the file **contents** are, which is exactly what the `diff` confirms.

## Project structure
- `manifest.json` — MV3 config & permissions.
- `background.js` — service worker: IndexedDB cache + provider calls (cross-origin lives here, never in a content script).
- `content/common.js` — the engine: detect source, build per-language cues, render & sync the overlay.
- `content/adapters/*` — per-site caption acquisition (YouTube, Netflix, ZDF, DW, Prime, Udemy, X, LinkedIn Learning).
- `content/subs-intercept.js` — MAIN-world subtitle/segment sniffer + page-world playhead relay.
- `offscreen-live.js` — the Live Translate audio session (tab capture ↔ Gemini ↔ playback).
- `popup.html` / `popup.js` — settings (keys, languages, appearance, per-video).
- `shared/`, `styles/`, `fonts/`, `icons/` — shared data, overlay styling, RTL font, icons.

## License
MIT — see [LICENSE](LICENSE).

The word-frequency lists in `data/freq/` (used to rank words worth learning and estimate their level) come from
[wordfreq](https://github.com/rspeer/wordfreq) by Robyn Speer and are CC BY-SA 4.0 — see `data/freq/LICENSE.txt`.

—

Made by [Nimanou](https://nimanou.com).

## Claude Code (optional, GitHub edition)

Translations, tips and Study cards can run on your own Claude subscription through Claude Code instead of an API key. A browser can't install a program by itself, so this takes one line in Terminal, once (macOS and Linux):

1. Install [Claude Code](https://claude.com/claude-code), run `claude` once and log in.
2. In the popup: **Keys → Claude Code → Copy**, paste the line into Terminal, press Enter.
3. **Test**, then choose *Claude Code* as the translation engine.

The line installs a tiny Perl bridge in `~/.subvibe/` (no Node needed) and registers it for the browsers it finds. Every call is logged to `~/.subvibe/bridge.log`. Everyone else keeps using an API key and never needs this. Details and uninstall: [bridge/README.md](bridge/README.md).

## Story board (YouTube, GitHub edition)

Beside the video, above the suggestions: every chunk of the subtitles with its translation, following the playhead. Press ﹖ (or Explain on the playing chunk) for the tips — the passage put simply in its own language, grammar, and the key words with level, part of speech and forms, coloured by word class. Click a sentence number to hear that sentence, Repeat ↻ to loop a chunk, 1× to listen slower, and ＋ to save a word to your Leitner boxes. "Subtitles on video: off" moves reading to the board, where the spoken words light up. Explanations are cached per video and per tips language.
