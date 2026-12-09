 # SubVibe — Privacy Policy

_Last updated: 15 November 2026_

SubVibe is a browser extension that overlays AI‑generated subtitles (translated or
same‑language) on streaming video, and can optionally speak the translation (Dub Mode).
This policy explains exactly what data SubVibe handles and where it goes.

## The short version
- SubVibe has **one optional service of its own**, *Community tips*, and it is **off until you
  say yes**. With it off, the developer never receives, sees, or stores any of your data. With
  it on, only the tips you get from your AI provider and an unreadable fingerprint of the
  chunk they explain are shared (see *Community tips* below).
- You bring your **own API key** (BYOK) for the provider you choose — OpenAI or Anthropic
  for translation, optionally Google for dub voices. Keys are stored **locally** on your
  device and used only to call that provider directly from your browser.
- Subtitle text — and, only if you explicitly enable the optional audio feature, captured
  audio — is sent **to the provider you chose**. Nothing else is sent anywhere.
- Generated subtitles and dub audio are cached **locally** on your device so replays are
  instant and free.
- SubVibe contains **no analytics, no tracking, and sells no data.**

## What is stored, and where
All of this lives locally in your browser (`chrome.storage.local` and IndexedDB) and never
leaves your device except as described in the next section:

- **Your API key(s)** — OpenAI, Anthropic, and/or Google, saved locally so SubVibe can call
  the corresponding API on your behalf. Each key is transmitted only to its own provider
  (`api.openai.com`, `api.anthropic.com`, `generativelanguage.googleapis.com`), as the
  standard authentication header on your own requests.
- **Your settings** — target language(s), translation engine and model, whether to show the
  original line, text size, position, style, sync offset, dub voice, and similar preferences.
- **A local subtitle and audio cache** — the subtitles and dub audio SubVibe generates,
  keyed per video, so re‑watching costs nothing and stays in sync.
- **A local activity log** — per‑call token counts and cost estimates, shown in the popup so
  you can see what your key is spending. It stays on your device.

You can clear the cache at any time from the popup (**Clear cache**). Removing the extension
deletes all of the above.

## What is sent to the AI provider you chose
To produce subtitles or dub audio, SubVibe sends the following **directly from your browser**
to the provider you selected, authenticated with **your** API key:

- **Subtitle / caption text** from the video you are watching — to OpenAI or Anthropic for
  translation (your choice of engine), and to OpenAI or Google to generate dub speech if you
  use Dub Mode.
- **Page text you choose to translate or simplify** — only when you invoke *Simplify with SubVibe*
  or *Screenshot with SubVibe* (right-click menu, popup or keyboard shortcut): the text you selected,
  or the text inside the page area you captured, goes to OpenAI or Anthropic. Nothing is sent, and
  no page is touched, until you invoke it.
- **Captured audio**, only if you explicitly enable the optional “audio fallback”
  transcription feature for videos that have no captions (sent to OpenAI). This feature is
  **off by default**, requires a one‑time setup, and only runs while you have started it.
- **Captured audio during Live Translate**, only while you have pressed Start: the current
  tab’s audio (or, if you pick one, an input device) streams to Google’s Gemini Live API with
  your key to produce translated speech and captions. The tab's sound is not recorded, and the
  stream ends the moment you press Stop or close the tab. The translated voice and its words
  are kept on your device, so watching a part again needs no call to Google. "Forget it" in
  the live card deletes them for a video. If you use Google's free key with no billing,
  Google's terms let it use what is sent to improve its products, and people at Google may
  review it. Google says it does not do this for people in the EU, the UK and Switzerland, or
  for anyone who has turned on billing. With “Tell the interpreter about the
  video” on (the default), Google also gets, at Start, the video’s title, your kept names and
  terms and, where the video has captions, up to 40 of its caption lines: one request with your
  key, sent with `store: false` so Google keeps no copy, to learn the names and terms heard in it.

- **With Claude Code instead of a key** (optional, only after you install its bridge): the same
  text goes to a small program on your own computer (`~/.subvibe/`), which hands it to the
  Claude Code CLI you are logged into, and Claude Code sends it to Anthropic under your Claude
  account. Each call adds one line (model, token counts, time) to `~/.subvibe/bridge.log` on your
  computer; the text you translate isn't logged, though a failed call's line can quote
  Claude Code's error message.

This data is processed under the provider’s own API data‑usage policy:
[OpenAI](https://openai.com/policies/), [Anthropic](https://www.anthropic.com/legal/privacy),
[Google](https://ai.google.dev/gemini-api/terms). SubVibe adds no processing of its own and
routes this data through no other party.

## Community tips (optional, off until you say yes)
The story board asks once, and the popup has a switch (*Share tips with other learners*). With
it on, before asking your AI provider to explain a chunk of a video, SubVibe asks
`tips.nimanou.com` whether another learner already shared tips for it, and after your provider
explains a chunk, the tips are shared back so the next learner gets them for free.

- **What is sent:** a fingerprint (SHA-256) of the video's ID, the chunk's words and the tips
  language, a second fingerprint of the video's ID (so tips are released at playback pace),
  and, when sharing, the learning part of the tips: the words with their meanings, levels and
  forms, grammar notes (quotes cut to six words), the one-line scene and speaker names as the
  tips name them. **Translations are never sent**: the translation of a passage, its simpler
  retelling and the sentence translations stay in your browser. Never the video's ID or name in
  readable form, never the subtitle text, never an account, a key, your settings or your history.
- **A one-time human check:** turning Community tips on opens a Cloudflare Turnstile check on
  `tips.nimanou.com`. Passing it gives this browser a random token for 30 days, which every
  request carries; it identifies no person. Tips for a video are then released no faster than
  the video plays, which keeps automated scraping out.
- **What the service stores:** the fingerprint, the tips language, the video's language and the
  tips. It stores no IP address; for rate limits and to count one report per person it uses a
  salted hash of the address that changes every day.
- **Who sees it:** learners who use SubVibe with Community tips on, and only for a chunk they
  are watching (a fingerprint can only be made by someone who has that chunk). There is no
  list or search of stored tips. Shared tips are not sold, not used for advertising or training,
  and not used for any purpose other than showing them to learners.
- **Reports:** tips marked *Report* by two different people are hidden for everyone.
- Turn the switch off at any time; nothing is sent while it is off. The service runs on the
  developer's own server in Germany (Hetzner), behind Cloudflare's proxy.

## What is NOT collected
- No personal identifiers, browsing history, account information, or telemetry.
- No advertising, profiling, or data selling. The only sharing is Community tips, above, and
  only after you turn it on.
- SubVibe reads page content only on the streaming sites it supports (YouTube, Netflix, ZDF,
  DW, Amazon Prime Video, Udemy, X, LinkedIn Learning), to locate the caption track and draw the subtitle overlay — and,
  only when you invoke *Simplify* or *Screenshot* on a tab, on that one tab, to read the text you
  selected or captured. Screenshots are stored only on your device and leave it only through your
  own Download, Copy or Share action.

## Permissions, briefly
The Chrome Web Store edition has only the first, second, **storage**, **offscreen** and
**tabCapture** entries below, on YouTube, Netflix, Prime Video, ZDF, DW and Udemy. The others
belong to features that are only in the GitHub edition (see *Two editions* in the README).

- **Host access to the supported video sites** — to read the video’s caption track and draw
  the overlay.
- **api.openai.com / api.anthropic.com / generativelanguage.googleapis.com** — to send text
  (or, opt‑in, audio) for translation, speech generation, or transcription with your key.
- **activeTab / scripting / contextMenus** — run *Simplify* and *Screenshot* on the tab where you
  invoked them, and only then; no access to other tabs or to any site in the background.
- **storage / unlimitedStorage** — your local settings and the local subtitle/audio cache.
- **offscreen** — plays dub audio, and hosts the optional opt‑in audio‑fallback and Live
  Translate capture.
- **tabCapture** — reads the current tab’s audio for Live Translate, only after you press
  Start, and never in the background.
- **nativeMessaging** — talks to the optional Claude Code bridge, if you installed it. Without
  it, this permission does nothing.
- **Screenshots of any site (optional, asked only when you press "Allow screenshots")** — lets
  *Frame + this chunk* screenshot the tab on Netflix and other protected players. Chrome names it
  "Read and change all your data on all websites". The browser grants exactly that, but SubVibe
  uses it only to take a screenshot when you press one of its buttons or shortcuts, and never
  fetches local-network addresses with it. You can take it back on the same page.
- **Skills from clips (only when you press Make a skill)** — the clip's subtitle lines and a
  few still frames from your recording go to the AI provider you chose (or to Claude Code on
  your computer) to write the skill. The skill is kept in the browser's storage and in the .zip
  you download; nothing is shared.
- **Update check (copies installed from GitHub only)** — once a day the popup asks GitHub's
  public releases page whether a newer SubVibe is out. Nothing about you is sent beyond what any
  web request carries (your IP address). Store installs don't do this; the store updates them.

## Contact
Questions or requests: support@nimanou.com

## Changes
Material changes to this policy will be posted here with an updated date.
