# Install

## From the Chrome Web Store (most people)

1. **[Add SubVibe to Chrome](https://chromewebstore.google.com/detail/lmlnalcdaojhipggkcgdpibobbolbfne).**
   It works in Brave and Edge too.
2. Click the icon. The setup guide asks for your language and an API key from OpenAI, Anthropic
   or Google. The live voice needs the Google key.
3. Play a video. For subtitles, turn the player's own captions on once so SubVibe can read the
   track. For the voice, press *Hear it*.

## The full edition

1. Download `subvibe-v<version>.zip` from the
   [latest release](https://github.com/nuved/subvibe/releases/latest) and unzip it.
2. `chrome://extensions` → turn on **Developer mode** → **Load unpacked** → pick the unzipped folder.
3. Click the icon, paste your key, pick your language.

A clone of this repository loads the same way: it *is* the full edition, since there's no build
step. Chrome doesn't update an unpacked extension by itself; the popup says when a newer release is
out. What the full edition adds: [full-edition.md](full-edition.md).

## Firefox (experimental)

`./build.sh --firefox` builds a Firefox package from the same source. Load it in
`about:debugging#/runtime/this-firefox` → **Load Temporary Add-on**. Firefox keeps it until it
restarts; a permanent install needs the AMO listing, which is planned. The live voice is Chrome-only
(Firefox has no offscreen documents).

## Android

Chrome for Android can't run extensions. Firefox for Android could, once the AMO listing exists, on
sites without app-only DRM: ZDF, DW, Udemy, and YouTube with "Request desktop site". Netflix and
Prime Video don't play in any mobile browser. Some Chromium browsers with extension support can load
the Chrome package today, with the same limits. None of this is tested yet.
