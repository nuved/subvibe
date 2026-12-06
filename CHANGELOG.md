# Changelog

Each release's full notes are in [docs/releases/](docs/releases/) and on the
[GitHub releases page](https://github.com/nuved/subvibe/releases), where the packages are.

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
