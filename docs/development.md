# Working on SubVibe

Plain JavaScript, HTML and CSS for Manifest V3. No build step, no npm packages: load the folder
unpacked and reload the extension after a change (and reload the video tabs, or the old content
scripts keep running without a connection).

## Where things are

- `manifest.json`: MV3 config and permissions.
- `background.js`: the service worker: the IndexedDB cache and every call to a provider. Keys are
  read here, never in a content script.
- `content/common.js`: the subtitle engine. Finds the captions, builds the cues per language,
  draws and syncs the lines on the video.
- `content/adapters/*`: how each site's captions are found (YouTube, Netflix, ZDF, DW, Prime
  Video, Udemy, X, LinkedIn Learning).
- `content/subs-intercept.js`: runs in the page's world, catches subtitle files and the playhead.
- `offscreen-live.js`: the live voice (tab sound → Gemini → playback), and the kept voice.
- `popup.html` / `popup.js`: the popup and settings.
- `shared/`: pure modules, most with node tests. `shared/edition.js` says what each edition has.
- `bridge/`: the Claude Code bridge (full edition). `service/community-tips/`: the shared-tips Worker.

## Tests

```bash
node --test tools/tests/*.test.mjs   # unit tests, safety rules, reproducible build pieces
node tools/audit.mjs                 # security audit of the shipped files
node tools/tests/run-harness.mjs <node_modules with playwright-core> tools/tests/board-harness/harness.html
```

The harnesses in `tools/tests/*-harness/` drive the real `content/common.js` on a fake player in
headless Chromium; each file says what it checks.

## Packages and releases

```bash
./build.sh            # full edition       subvibe-v<version>.zip
./build.sh --store    # Chrome Web Store   subvibe-store-v<version>.zip
./build.sh --firefox  # Firefox            subvibe-firefox-v<version>.zip
./build.sh --dev      # a test build: the popup shows "<version> dev <commit>"
```

Every build writes `<zip>.files.sha256` beside the zip and is reproducible (see
[verify.md](verify.md)).

Work goes to `dev`. CI (`.github/workflows/ci.yml`) runs the tests, the audit and all four builds
on every push and pull request, checks that two builds are byte-identical, and leaves `--dev`
packages on each `dev` run. CodeQL (`codeql.yml`) scans the code; Dependabot updates the Actions.

A release is a tag on `main`: merge `dev` into `main` through a pull request, then tag
`v<version>` (the tag must match `manifest.json`). `release.yml` builds the packages from the tag,
attests them and publishes the GitHub release with `docs/releases/v<version>.md` as its notes. The
store zip from that release is the one uploaded to the Chrome Web Store.
