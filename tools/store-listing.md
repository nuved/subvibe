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

• Live Translate runs on Google's newest Gemini live-translation model, and
  it is told what the video is about, so it knows the names and the topic
• While the live voice speaks, its words appear on the video and light up
  as you hear them, so what you read is what you hear
• A new look: a calm light theme, a dark theme, and Live Translate on top,
  one click away
• Word highlight in five colours, with a preview of your subtitles right in
  the settings
• A setup guide for language and keys, and a key check that says plainly
  what is wrong with a key
• Newer translation models to choose from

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
• Film mode — a voice reads the translated subtitles aloud, for the videos
  you would rather listen to
• Bring your own key — nothing is billed by SubVibe; you pay your provider
  directly, usually cents an hour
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

Made with care by an independent developer. Version numbers honor the maker's
father — that's why they start at 1330.

---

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
