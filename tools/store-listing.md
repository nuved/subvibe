# Chrome Web Store listing — description (EN)

Versioned here since the 2026-08-01 rejection (violation "Spam and Placement in
the Store" / excessive keywords, reference "Yellow Argon"): the reviewer quoted
the supported-sites sentence ("YouTube, Netflix, ZDF, Deutsche Welle, Amazon
Prime Video, and Udemy") as keyword spam.

HOUSE RULE, hardened after the rule's first version wasn't enough — a single
sentence that still LISTED six brands was flagged even though each name appeared
once:

  **Name ZERO third-party streaming/video brands in the description body or in
  promo images.** Describe supported sites by CATEGORY only (streaming services,
  broadcasters, online-course sites). The only brand names allowed are the AI
  key providers the user actually configures (OpenAI, Anthropic, Google) — they
  are functional, not decorative, and never appear as a marketing list. Product
  UI screenshots are fine. When in doubt, cut the brand.

Two editions (2026-12-03): the Chrome Web Store carries the simple edition
(`./build.sh --store`): Live Translate, subtitles, styles, Film mode, Library.
No Learn tab, story board, Shot, Clip or Claude Code bridge, so the listing
promises none of them. The title and the short description are NOT typed into
the dashboard: the store reads them from manifest.json (`name`, `description`).

1330.5 (2026-12-04): the operator dropped "AI" from the title and chose the
one that says what it does. Screenshots re-shot on today's popup (Live on top,
two tabs); the store still showed the dark August popup.

## Name (manifest.json `name`, max 75 chars)

SubVibe - Live Translate & Subtitles for Video

## Short description (manifest.json `description`, max 132 chars)

Hear or read any video in your language: live voice translation and in-sync
subtitles, cached free on replay.

Paste everything between the two lines into Store listing → Description.

---

Hear or read any video in your language. SubVibe translates what you watch,
as a live voice you hear or as subtitles timed exactly to the player, with a
karaoke highlight that lights up each word as it's spoken.

Bring your own API key (OpenAI, Anthropic, or Google). Everything runs directly
from your browser to the provider you choose — no SubVibe servers, no account,
no tracking. Translated videos are cached on your device, so replays are free.

New in this version

• The live voice now stays in sync when you watch again. SubVibe keeps the
  translated voice on your device, tied to the video's time: rewind, or play
  the video a second time, and the voice starts with the speaker, with no
  lag and no cost.
• Earlier / Later buttons move the voice and its words together, remembered
  for each video.
• On the first viewing a small delay remains, as with any live interpreter.
• Pausing the video holds the voice and the line until you press play; long
  speeches are kept whole.

Fixed in this version

• Words on the video and no voice after pausing or jumping, sometimes for
  minutes
• The voice falling behind its words after every pause
• Parts that replayed with no voice, or with a voice and no words
• Two voices speaking at once at the start of some videos

Two ways to follow a video

• Live Translate — hear the video in your language as it plays, powered by
  Google Gemini. It listens to the tab's own sound, so no microphone is
  needed, works across 70+ languages, and starts with one click.
• Subtitles — reads the video's own caption track and translates ahead of the
  playhead, so lines land exactly on time. Show a second language beside the
  original for learning.

More of what it does

• Karaoke word highlight — follow along word by word as it's spoken, built for
  language learners
• Make it yours — style presets plus full control of font, size, color, and
  position; drag the subtitles anywhere. Styling and karaoke also work on the
  video's own original captions, with no translation and no cost — handy for
  learners, or just to resync captions to the picture.
• Film mode — a dubbing voice in your language for films that have
  subtitles, for the videos you would rather listen to
• Bring your own key — nothing is billed by SubVibe; you pay your provider
  directly, usually cents an hour. Google's key for the live voice is free
  and needs no card.
• Sync dock for time-shifted live streams; recorded videos stay frame-exact
  automatically
• Local library and cache — every translated video is saved on your device;
  replays are instant and free
• Cost meter — see what today's watching actually cost
• Light and dark theme

Where it works

SubVibe runs right inside the player on the streaming services, public
broadcasters, and online-course sites it supports, with more on the way. On
every other page it stays completely inactive.

Privacy

Your keys and your cache never leave your device. Subtitle text, and for Live
Translate the tab's sound, go only to the AI provider you configured, with
your own key. No analytics, no tracking, no middleman. Full policy: see the
Privacy link on this page.

Open source: every file of this extension can be checked against the public
code on GitHub (nuved/subvibe) with one command, so you know you run exactly
what is published there.

Made with care by an independent developer.

---

## Replies to reviews (2026-12-06 drafts)

Pierre Denis (review of Oct 1, 2026: the live voice lags, no sync adjustment). Send once 1330.6
is live on the store:

> Thank you, Pierre, this was exactly the right thing to ask for. Version 1330.6 keeps the translated
> voice on your device, tied to the video's time: rewind or watch again and it plays in sync with the
> picture, with no lag. It also adds Earlier / Later buttons to move the voice, remembered per video.
> On the first viewing a small delay stays, as with any live interpreter. Let me know how it works for you.

Aryan Moradi: "Thank you, Aryan! Glad it's fast for you."

Masoud Soroush: "Thanks, Masoud, that's lovely to hear."

Mohammadreza A. Fard: "Thank you! Learning a language with real videos is exactly what SubVibe is for.
Try the word highlight and showing both lines at once, the original above your language."

## Rejected wording (keep it out of the description)

2026-12-09, operator: the store counts anything that is not about what the extension does as spam.
So no apology and no story in the description; the "Fixed in this version" list states the fixes
only. The apology is in the GitHub release notes (docs/releases/v1330.7.0.md).

2026-12-06, 1330.6 rejected as "Keyword Spam" (reference Yellow Argon), quoting the line
"Version numbers honor the maker's father — that's why they start at 1330." The store counts text
that doesn't describe what the extension does as irrelevant keywords. The tribute stays in the
README and the popup's version line, never in the store description.

## Screenshots (dashboard order — store max 5)

1. the real-footage shot already in the store (two lines, karaoke)
2. the second real-footage shot already in the store
3. store-live-1280x800.png      — Live Translate running, its settings open
4. store-subtitles-1280x800.png — engine, model, cached-free story
5. store-style-1280x800.png     — preview, looks, size, in the dark theme
   (spares: store-trust-1280x800.jpg, store-hero-1280x800.jpg; store-learn is
   for the full edition only and must not go to the store)

## Promo tiles

promo-small-440x280.jpg · promo-marquee-1400x560.jpg — paper background, Baloo
wordmark, "Every video speaks your language." (No third-party brands anywhere.)

## Icon

Daylight coral mark, regenerated at 16/32/48/128 in icons/ (tools/
store-screenshots/icon.html is the source; capture recipe in the README).
