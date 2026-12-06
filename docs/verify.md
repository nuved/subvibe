# Check your copy

SubVibe sees what you watch and holds your API keys, so you shouldn't have to take our word for
what it does. Every file the Chrome Web Store gives you can be compared with the public source here.
One command does it.

## The short way

Node 18 or newer, nothing to install:

```bash
git clone https://github.com/nuved/subvibe && cd subvibe
node tools/verify/verify.mjs              # the package the Chrome Web Store serves today
node tools/verify/verify.mjs --installed  # the copy installed in your own Chrome, Brave or Edge
```

It downloads the matching GitHub release's store zip (`subvibe-store-v<version>.zip`), compares
every file and prints `✓ the same` or the files that differ:

```
Chrome Web Store, lmlnalcdaojhipggkcgdpibobbolbfne
  version 1330.5.0, compared with https://github.com/nuved/subvibe/releases/download/v1330.5.0/subvibe-store-v1330.5.0.zip
  same      manifest.json  (set aside, added by the store: update_url)
  set aside _metadata/verified_contents.json  (the store's signature of the files)
  ✓ the same: 117 files identical to release v1330.5.0 (the source at tag v1330.5.0).
```

That is the real output of 2026-12-06. Two things are set aside because the store adds them
itself: `update_url` (and sometimes `key`) in `manifest.json`, and the `_metadata/` folder, which
holds Google's signature of the files. Nothing else may differ.

Other options: `--dir <folder>` checks an unpacked copy anywhere, `--crx <file>` a `.crx` you
downloaded, and `--ref <zip>` compares with a zip you built yourself instead of the release's.

## Why the release zip can be trusted

- **It's built by GitHub, from the tag.** `.github/workflows/release.yml` builds every package from
  a version tag on `main` and refuses tags anywhere else. From 1330.6 on, every file of a release
  carries GitHub's build attestation (Sigstore), proof of which workflow and which commit made it:

  ```bash
  gh attestation verify subvibe-store-v1330.6.0.zip --repo nuved/subvibe
  ```

- **The build is reproducible.** `./build.sh --store` at the tag gives the same zip, byte for byte,
  on any machine: sorted files, the commit's date on every file, fixed permissions. CI checks this
  on every push, and a Mac build matches GitHub's Linux build.
- **It's the source, readable.** SubVibe has no build step: nothing minified or bundled. The store
  zip is the source with two files changed, both visible in `build.sh`: `manifest.json` (fewer
  permissions and sites) and one word in `shared/edition.js` (`"full"` → `"store"`).

## Without Node

Each zip on a release has a `.files.sha256` list beside it, every file's SHA-256. Inside an
unpacked copy:

```bash
shasum -a 256 -c subvibe-store-v<version>.files.sha256
```

Every line should say `OK` except `manifest.json`, which the store changes by its `update_url`.
`SHA256SUMS` on the release lists the hashes of the zips themselves.

Chrome keeps installed extensions at `…/<browser profile>/Extensions/lmlnalcdaojhipggkcgdpibobbolbfne/<version>_0/`.

## Build it yourself

```bash
./build.sh --store   # subvibe-store-v<version>.zip, the zip uploaded to the Chrome Web Store
./build.sh           # subvibe-v<version>.zip, the full edition
```

If something doesn't match, please [open an issue](https://github.com/nuved/subvibe/issues).
