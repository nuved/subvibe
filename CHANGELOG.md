# Changelog

Each release's full notes are in [docs/releases/](docs/releases/) and on the
[GitHub releases page](https://github.com/nuved/subvibe/releases), where the packages are.

## 1330.8.0 (2026-12-09)

- The setup page says that Google's key is free and needs no card, and what the live voice costs for
  someone who turns billing on at Google (about 4 cents a minute).
- The privacy page says what Live keeps since 1330.6 (the translated voice and its words, on the
  device, deleted with "Forget it"), and what Google may do with what is sent on its free key.
- No change to how the extension works; the fixes of 1330.7 are all in.

## 1330.7.0 (2026-12-09)

Fixes for the live voice of 1330.6. All were found on real videos, most with a recorder on the capture page.

- Fixed: after a pause or a jump the words went on and no voice was heard, sometimes for minutes. The
  volume of the live voice, turned down while a kept sentence plays, could stay down.
- Fixed: after a pause the voice came later than its words, by the length of the pause, and each
  pause added to it. The silence Google sends while nothing is said is no longer queued.
- Fixed: a part marked as heard with no voice kept for it (music under the speech, a sentence that
  could not be placed) was replayed as silence. Such a part, and any gap of more than 2.5 s between
  kept sentences, goes to Google again.
- Fixed: over continuous speech only the first piece of the words was kept, so the kept voice played
  with no words on the video. Every piece is kept now.
- Fixed: two kept sentences that overlap were played at once. They play one after the other.
- Fixed: going to another video (a Short to a video) could leave the old video's kept lines on screen
  and hide the live words. A loading video is no longer taken for a live stream.
- A pause hold that is wrong ends by itself when the tab makes sound.
- The two live lines share one edge when they read in opposite directions (English over Persian).

## 1330.6.0 (2026-12-06)

- The live voice is kept on the device, tied to the video's time, and plays on the picture when you
  rewind or watch again: no lag, no call to Google, no cost.
- Earlier / Later moves the kept voice and its words together, per video.
- The kept voice's words are shown by the subtitle engine: on time, styled, with the word highlight;
  long speeches are kept in pieces, a seek keeps them.
- Pausing holds the voice and the line; a jump clears the old spot at once.
- Settings is its own page; the subtitle translator moved there; nothing goes to a text translator
  while the live voice's words are the line.
- Verifiable releases: reproducible zips, per-file SHA-256 lists, GitHub build attestation, and
  `tools/verify/verify.mjs` to check the store's package (or your install) against the release.
- CI runs the tests, builds all four packages and checks the build is reproducible on every push.
- CodeQL and SubVibe's own safety tests check every change; content scripts no longer read the AI
  keys (the worker answers yes or no).
- Fixed: Chinese, Japanese, Korean, Hindi and Thai subtitle lines were laid out right to left.
- The README is short again; the details moved to docs/ (install, full edition, verify, development).

## 1330.5.0 (2026-12-04)

- The live voice on Google's newest Gemini live-translation model, told what the video is about.
- Its words on the video, lighting up as you hear them.
- New look (light and dark), the live voice on top of the popup; word highlight in five colours;
  setup guide and key check; newer translation models.
- Two editions: the Chrome Web Store edition and the full GitHub edition.
