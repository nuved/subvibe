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
  <a href="docs/verify.md"><img src="https://img.shields.io/badge/store%20package-verifiable-2b2622" alt="The store package can be checked against this source"></a>
  <a href="https://github.com/nuved/subvibe/actions/workflows/ci.yml"><img src="https://github.com/nuved/subvibe/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI"></a>
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/lmlnalcdaojhipggkcgdpibobbolbfne"><b>Add to Chrome</b></a>
  &nbsp;·&nbsp;
  <a href="https://www.youtube.com/watch?v=dUAj5F1kb9E">Watch it work</a>
  &nbsp;·&nbsp;
  <a href="#two-editions">Two editions</a>
  &nbsp;·&nbsp;
  <a href="docs/verify.md">Check your copy</a>
  &nbsp;·&nbsp;
  <a href="https://nimanou.com/subvibe/privacy">Privacy</a>
</p>

## The idea

Most of what's worth watching was never dubbed into your language. SubVibe sits inside the player,
reads the video's captions or listens to the tab's sound, and gives you the video in your language
while it plays: spoken, written, or both.

Nothing sits in the middle. The extension calls the provider whose key you entered (OpenAI,
Anthropic or Google) straight from your browser, and everything it translates stays on your device,
so the second viewing is instant and free.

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

Press *Hear it in* your language and a voice interprets the video as it plays, from the tab's own
sound, no microphone. It's told what the video is about, so names come out right, and its words
appear on the video, lighting up as you hear them. The voice is kept on your device: rewind or watch
again and it plays right on the picture, in sync, without calling Google. Google Gemini, 70+ languages.
</td>
<td width="50%" valign="top">
<img src="tools/store-screenshots/store-subtitles-1280x800.png" alt="The SubVibe popup on the Subtitles tab: translate into Persian, with the engine and model choice.">

**Read it**

SubVibe takes the whole caption track and translates ahead of the playhead, so every line is ready
before you reach it, tied to the exact playback time: scrub, pause, rewatch, it follows. 70+
languages, right to left done properly (Persian, Arabic, Hebrew, Urdu), with a bundled Persian font.
</td>
</tr>
</table>

## New in 1330.6

- **The live voice, in sync the second time.** What you've heard is kept, tied to the video's
  time. Rewind 30 seconds and the voice starts with the speaker; no lag, no cost.
  *Earlier / Later* moves it, per video.
- **Its words are real subtitles on replay:** on time, in your style, with the word highlight.
  Pausing holds the voice and the line together.
- **Check your copy.** One command proves the store's package is this source, file by file.
  Releases are reproducible and attested by GitHub ([how](docs/verify.md)).
- **Checked on every change:** GitHub's CodeQL scanner and SubVibe's own safety tests
  ([SECURITY.md](SECURITY.md)). The first scan caught Chinese, Japanese and Korean lines shown
  right to left; fixed.

**1330.7** fixes the live voice going silent or falling behind its words after a pause or a jump,
and kept parts that replayed with no voice or no words. **1330.8** adds to the setup page that
Google's key is free.

All changes: [CHANGELOG](CHANGELOG.md) and the [release notes](https://github.com/nuved/subvibe/releases).

## Good for learning a language

<table>
<tr>
<td width="50%" valign="top">

Show the translation, the original, or both. Words light up as they're spoken, in five highlight
colours. Or skip translation and put your style and the highlight on the video's *own* captions,
free, and handy to resync them to the picture.

Seven looks (Classic, YouTube, TikTok, Pill, Snap, Cinema, Minimal) or your own font, colours and
size. Drag a line anywhere. Language, position, size and sync are remembered per video.
</td>
<td width="50%" valign="top">
<img src="tools/store-screenshots/store-style-1280x800.png" alt="The Style tab in the dark theme: a subtitle preview, the looks, and the word highlight colours.">
</td>
</tr>
</table>

## Also in the box

- **Film mode** reads the translated subtitles aloud as a dubbing voice, the original kept quiet
  underneath.
- **The Library** keeps every translated video; a replay makes no provider calls.
- **A cost meter** shows what today's watching cost. You pay your provider, usually cents an hour.
- A sync dock for time-shifted live streams, and a light and a dark theme.

## Install

**[Add SubVibe to Chrome](https://chromewebstore.google.com/detail/lmlnalcdaojhipggkcgdpibobbolbfne)**,
click the icon, and the setup guide asks for your language and an API key (the live voice needs a
Google one). Works on YouTube, Netflix, Prime Video, ZDF, Deutsche Welle and Udemy; everywhere else
it stays off.

Full edition, Firefox and Android: [docs/install.md](docs/install.md).

## Two editions

One source, two packages. The store edition keeps the permissions its users already accepted, so
an update never asks for anything new. The full edition is free on GitHub and has the extras, which
need more permissions or are still young.

| | Chrome Web Store | GitHub release |
|---|---|---|
| Subtitles, styles, the live voice, Film mode, Library | yes | yes |
| YouTube, Netflix, Prime Video, ZDF, DW, Udemy | yes | yes |
| X and LinkedIn Learning | | yes |
| Story board, tips, Learn tab, word cards | | yes |
| Shot, Clip, Video to Skill, Simplify | | yes |
| Claude Code instead of an API key | | yes |

What the extras do: [docs/full-edition.md](docs/full-edition.md).

## Your key, your device

No SubVibe servers, accounts, ads or tracking. Your key stays in your browser and goes only to the
provider it belongs to, along with the subtitle text (or, for the live voice, the tab's sound).
[Privacy policy](https://nimanou.com/subvibe/privacy) · [Security](SECURITY.md)

## Check your copy

No build step, nothing minified: the files here are what runs. To prove the store gave you exactly
this source:

```bash
node tools/verify/verify.mjs              # the package the Chrome Web Store serves now
node tools/verify/verify.mjs --installed  # the copy in your own browser
```

It compares every file with the GitHub release and prints `✓ the same`, or the files that differ.
Details, and how to check without Node: [docs/verify.md](docs/verify.md). Working on the code:
[docs/development.md](docs/development.md).

## License

MIT, see [LICENSE](LICENSE). Word-frequency lists in `data/freq/` come from
[wordfreq](https://github.com/rspeer/wordfreq) by Robyn Speer (CC BY-SA 4.0). The film frame is
from [Sintel](https://durian.blender.org), © Blender Foundation, CC BY 3.0.

Made by [Nimanou](https://nimanou.com). Version numbers start at 1330 in honour of the maker's
father.
