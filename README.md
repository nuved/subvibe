<p align="center">
  <a href="https://chromewebstore.google.com/detail/lmlnalcdaojhipggkcgdpibobbolbfne">
    <img src="tools/store-screenshots/promo-marquee-1400x560.jpg" width="100%" alt="SubVibe. Every video speaks your language: a German line and its Persian translation, the spoken words highlighted.">
  </a>
</p>

<h1 align="center">SubVibe</h1>

<p align="center">
  <b>Hear or read any video in your language.</b>
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/lmlnalcdaojhipggkcgdpibobbolbfne"><img src="https://img.shields.io/chrome-web-store/v/lmlnalcdaojhipggkcgdpibobbolbfne?label=Chrome%20Web%20Store&color=d1502e" alt="Chrome Web Store version"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-d1502e" alt="MIT license"></a>
  <a href="#open-source-and-you-can-check-it"><img src="https://img.shields.io/badge/build%20step-none-2b2622" alt="No build step"></a>
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/lmlnalcdaojhipggkcgdpibobbolbfne"><b>Add to Chrome</b></a>
  &nbsp;·&nbsp;
  <a href="https://www.youtube.com/watch?v=dUAj5F1kb9E">Watch it work</a>
  &nbsp;·&nbsp;
  <a href="#two-editions">Two editions</a>
  &nbsp;·&nbsp;
  <a href="https://nimanou.com/subvibe/privacy">Privacy</a>
</p>

## The idea

Most of what's worth watching was never dubbed into your language, and its subtitles rarely
include it either. SubVibe hands that choice to the person watching. It sits inside the player,
reads the video's caption track or listens to the tab's sound, and gives you the video in your
language while it plays: spoken, written, or both.

Nothing sits in the middle. The extension calls the provider whose key you entered (OpenAI,
Anthropic or Google) straight from your browser, and every translated line is kept on your
device, so watching something a second time is instant and free.

<p align="center">
  <a href="https://www.youtube.com/watch?v=dUAj5F1kb9E">
    <img src="tools/store-screenshots/store-hero-1280x800.jpg" width="88%" alt="A film frame with two subtitle lines: the English original and the Persian translation, the words being spoken highlighted.">
  </a>
  <br>
  <sub>The original line and yours, the words being spoken lit up. Film: Sintel, © Blender Foundation, CC BY.</sub>
</p>

## Two ways to follow a video

<table>
<tr>
<td width="50%" valign="top">
<img src="tools/store-screenshots/store-live-1280x800.png" alt="The SubVibe popup with the live voice running in Persian and its settings open.">

**Hear it**

Press *Hear it in* your language and a voice translates the video while it plays. It listens to
the tab's own sound, so no microphone is involved, and it's told what the video is about, so
names and topic come out right. The voice's words also appear on the video and light up as you
hear them. It runs on Google Gemini's live translation, in 70+ languages.
</td>
<td width="50%" valign="top">
<img src="tools/store-screenshots/store-subtitles-1280x800.png" alt="The SubVibe popup on the Subtitles tab: translate into Persian, with the engine and model choice.">

**Read it**

SubVibe fetches the whole caption track up front and translates the lines ahead of the playhead,
so each one is ready before you reach it. Cues are tied to the exact playback time: scrub, pause,
rewatch, they follow. A toolbar badge shows how far ahead it's ready. 70+ languages, with
right-to-left support (Persian, Arabic, Hebrew, Urdu) and a bundled Persian font.
</td>
</tr>
</table>

## Good for learning a language

<table>
<tr>
<td width="50%" valign="top">

Show the translation, the original line, or both stacked. Words light up as they're spoken,
word-exact on auto-captions and closely estimated elsewhere, in five highlight colours.

You can also skip translation: put your style and the word highlight on the video's *own*
captions. That costs nothing, and it's a handy way to resync captions to the picture.

Seven looks (Classic, YouTube, TikTok, Pill, Snapchat, Cinema, Minimal), or your own font,
colours, outline and size. Drag each line where you want it. Languages, position, size and a
sync nudge are remembered per video.
</td>
<td width="50%" valign="top">
<img src="tools/store-screenshots/store-style-1280x800.png" alt="The Style tab in the dark theme: a subtitle preview, the looks, and the word highlight colours.">
</td>
</tr>
</table>

## Also in the box

- The live voice is kept on your device. Rewind, or watch the video again, and the voice plays
  on the picture, with no lag and no call to Google. Earlier / Later buttons move it, per video.
- Read the subtitles aloud (Film mode) is a dubbing voice for films that have subtitles: each
  translated line is spoken at its own moment, with the original kept quiet underneath.
- The Library keeps every translated video on your device. A replay makes no provider calls
  (DevTools ▸ Network shows it).
- A cost meter shows what today's watching cost. You pay your provider directly, usually cents
  an hour, and SubVibe bills nothing.
- A sync dock for time-shifted live streams. Recorded videos stay in sync by themselves.
- A light and a dark theme.

## New in 1330.6

- The live voice is kept on your device, tied to the video's time. A part you have heard once
  plays its voice right on the picture, with no connection and no cost: rewind, or watch again.
- Earlier / Later moves the voice and its words together, remembered per video.
- On replay the voice's words are shown by the subtitle engine itself: on time, in your style,
  with the word highlight.
- Pausing holds the voice and the line; long speeches are kept whole.
- You can check that the store's package is this source, file by file (below).

The full list is in the [release notes](https://github.com/nuved/subvibe/releases).

## Where it works

YouTube, Netflix, Amazon Prime Video, ZDF, Deutsche Welle and Udemy. The full edition adds X and
LinkedIn Learning. On every other page SubVibe stays inactive.

## Install

1. **[Add SubVibe from the Chrome Web Store](https://chromewebstore.google.com/detail/lmlnalcdaojhipggkcgdpibobbolbfne).**
2. Click the icon. The setup guide asks for your language and an API key from OpenAI, Anthropic
   or Google. The live voice needs the Google one.
3. Play a video. Turn the player's own captions on once so SubVibe can read the track, or press
   *Hear it* for the voice.

The store version is the simple one: subtitles, styles, the live voice, Film mode and the Library.
The rest lives in the full edition, see [Two editions](#two-editions).

<details>
<summary><b>From source (the full edition)</b></summary>

1. `chrome://extensions` → enable **Developer mode**.
2. **Load unpacked** → select this folder, or the unzipped package from the
   [latest release](https://github.com/nuved/subvibe/releases/latest).
3. Click the icon → paste your API key, pick your language(s).
</details>

<details>
<summary><b>Firefox (experimental)</b></summary>

`./build.sh --firefox` builds a Firefox package (same source, two manifest tweaks). Load it via
`about:debugging#/runtime/this-firefox` → **Load Temporary Add-on**. An AMO listing is planned,
which Firefox needs for permanent installs. The live audio features are Chrome-only (Firefox has
no offscreen API).
</details>

<details>
<summary><b>On Android?</b></summary>

Chrome for Android can't run extensions, so no extension can work there. What does work:

- Firefox for Android (planned, via the AMO listing) is realistic on DRM-free sites: ZDF, DW,
  Udemy, and YouTube in "Request desktop site" mode. Netflix and Prime Video don't allow
  mobile-browser playback at all (app-only DRM), on any browser.
- Chromium browsers with extension support (Quetta, Lemur, Edge Canary) can install the normal
  Chrome build today, with the same site caveats.
</details>

## Your key, your device

SubVibe has no servers of its own, no accounts, no ads and no tracking. Your API key is stored
locally and used to call that provider directly from your browser. Subtitle text, and for the
live voice the tab's sound, go only to the provider you configured. Nothing else leaves your
device. → **[Privacy policy](https://nimanou.com/subvibe/privacy)**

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
load it as described under Install. `shared/edition.js` lists what each edition leaves out.

<details>
<summary><b>Story board</b> (YouTube, full edition)</summary>

Beside the video, above the suggestions: every chunk of the subtitles with its translation,
following the playhead. Press ﹖ (or Explain on the playing chunk) for the tips: the passage put
simply in its own language, grammar, and the key words with level, part of speech and forms,
coloured by word class. Click a sentence number to hear that sentence, Repeat ↻ to loop a chunk,
1× to listen slower, and ＋ to save a word to your Leitner boxes. "Subtitles on video: off" moves
reading to the board, where the spoken words light up. Explanations are cached per video and per
tips language.
</details>

<details>
<summary><b>Translated screenshots</b> (full edition)</summary>

Right-click any page → *Screenshot with SubVibe*: the visible area, the full page, a dragged
region or one element, with the page's own text in your language (the site's fonts and layout,
right-to-left handled). Edit a translation and re-shoot, add a clean frame, then download, copy
or share. Shots stay on your device.
</details>

<details>
<summary><b>Claude Code instead of an API key</b> (full edition, macOS and Linux)</summary>

Translations, tips and Study cards can run on your own Claude subscription through Claude Code
instead of an API key. A browser can't install a program by itself, so this takes one line in
Terminal, once:

1. Install [Claude Code](https://claude.com/claude-code), run `claude` once and log in.
2. In the popup: **Keys → Claude Code → Copy**, paste the line into Terminal, press Enter.
3. **Test**, then choose *Claude Code* as the translation engine.

The line installs a tiny Perl bridge in `~/.subvibe/` (no Node needed) and registers it for the
browsers it finds. Every call is logged to `~/.subvibe/bridge.log`. Everyone else keeps using an
API key and never needs this. Details and uninstall: [bridge/README.md](bridge/README.md).
</details>

## Open source, and you can check it

SubVibe has no build step. It's vanilla JS, HTML and CSS, nothing minified or bundled: the files
in this repo are what ships and runs.

<details>
<summary><b>Check your copy: the store's package is this source</b></summary>

One command, Node 18 or newer, nothing to install:

```bash
node tools/verify/verify.mjs              # the package the Chrome Web Store serves today
node tools/verify/verify.mjs --installed  # the copy installed in your own Chrome, Brave or Edge
```

It compares every file with the store zip of the matching GitHub release (`subvibe-store-v<version>.zip`)
and prints `✓ the same` or the files that differ. Set aside, because the store adds them itself:
`update_url` in `manifest.json` and the `_metadata/` folder (Google's signature of the files).
Nothing else may differ. The store's 1330.5 passed this on 2026-12-06: 117 files identical.

Why the release zip can be trusted:

- GitHub Actions builds it from the version tag (`.github/workflows/release.yml`), and every file on
  the release carries GitHub's build attestation, so anyone can check where it came from:
  `gh attestation verify subvibe-store-v<version>.zip --repo nuved/subvibe` (from 1330.6 on).
- The build is reproducible: `./build.sh --store` at the tag gives the same zip, byte for byte, on
  any machine (sorted files, one date, fixed permissions). CI checks this on every push.
- The store zip is the source with two files changed, both shown in full in `build.sh`:
  `manifest.json` (fewer permissions and sites) and one word in `shared/edition.js` (`"full"` →
  `"store"`). Nothing is minified, so any difference is readable.
- Each zip has a `.files.sha256` list beside it; inside an unpacked copy,
  `shasum -a 256 -c subvibe-store-v<version>.files.sha256` checks it without Node (the store's
  `manifest.json` differs there by its `update_url`).

Build the packages yourself:

```bash
./build.sh --store   # → subvibe-store-v<version>.zip, the zip uploaded to the Chrome Web Store
./build.sh           # → subvibe-v<version>.zip, the full edition attached to the GitHub release
```
</details>

<details>
<summary><b>Project structure</b></summary>

- `manifest.json`: MV3 config and permissions.
- `background.js`: service worker with the IndexedDB cache and the provider calls (cross-origin
  lives here, never in a content script).
- `content/common.js`: the engine. Detects the source, builds per-language cues, renders and
  syncs the overlay.
- `content/adapters/*`: per-site caption acquisition (YouTube, Netflix, ZDF, DW, Prime, Udemy, X,
  LinkedIn Learning).
- `content/subs-intercept.js`: MAIN-world subtitle/segment sniffer and page-world playhead relay.
- `offscreen-live.js`: the live voice's audio session (tab capture ↔ Gemini ↔ playback).
- `popup.html` / `popup.js`: settings (keys, languages, appearance, per-video).
- `shared/`, `styles/`, `fonts/`, `icons/`: shared data, overlay styling, RTL font, icons.
</details>

## License

MIT, see [LICENSE](LICENSE).

The word-frequency lists in `data/freq/` (used to rank words worth learning and estimate their
level) come from [wordfreq](https://github.com/rspeer/wordfreq) by Robyn Speer and are
CC BY-SA 4.0, see `data/freq/LICENSE.txt`. The film frame above is from
[Sintel](https://durian.blender.org), © copyright Blender Foundation, CC BY 3.0.

Made by [Nimanou](https://nimanou.com). Version numbers start at 1330 in honour of the maker's
father.
