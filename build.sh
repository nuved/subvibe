#!/bin/bash
# ─────────────────────────────────────────────────────────────────────────────
#  build.sh — reproducible package builder for the SubVibe browser extension.
#
#  SubVibe has NO build step: it's vanilla JS/HTML/CSS, nothing minified or
#  bundled. So the files in this repo ARE the files that ship and run. This
#  script zips them (minus dev-only files), so anyone can reproduce a package
#  from source.
#
#  Two editions come out of the same files (shared/edition.js):
#    full   everything: for the GitHub release and for people who load the folder.
#    store  the Chrome Web Store package: subtitles, styles, Live voice, Film mode
#           and the Library. No Claude Code bridge, story board, Learn tab, Shot or
#           Clip, and none of the permissions only those need.
#
#  Usage:  ./build.sh --store            → subvibe-store-v<version>.zip          (upload this to the Chrome Web Store)
#          ./build.sh                    → subvibe-v<version>.zip                (full, attach to the GitHub release)
#          ./build.sh --firefox          → subvibe-firefox-v<version>.zip        (full, Firefox)
#          ./build.sh --store --firefox  → subvibe-store-firefox-v<version>.zip  (store edition, Firefox)
#
#  A store or Firefox package is the SAME source with a rewritten manifest.json
#  and, for the store, one word changed in shared/edition.js ("full" → "store").
#  Both transforms are below, inline, so a reviewer can read the whole "build
#  step". SUBVIBE_OUT_DIR=<folder> writes the zip there instead of here.
#  Tests: tools/tests/store-build.test.mjs.
# ─────────────────────────────────────────────────────────────────────────────
set -e
cd "$(dirname "$0")"

STORE=0; FIREFOX=0; DEV=0
for a in "$@"; do
  case "$a" in
    --store) STORE=1 ;;
    --firefox) FIREFOX=1 ;;
    --dev) DEV=1 ;;   # a test build: "dev <commit>" in the version the popup shows; never a release
    *) echo "usage: ./build.sh [--store] [--firefox] [--dev]" >&2; exit 2 ;;
  esac
done

VER=$(grep -m1 '"version"[[:space:]]*:' manifest.json | grep -oE '[0-9]+(\.[0-9]+)+')
NAME="subvibe"
[ "$STORE" = 1 ] && NAME="$NAME-store"
[ "$FIREFOX" = 1 ] && NAME="$NAME-firefox"
OUT_DIR="$(cd "${SUBVIBE_OUT_DIR:-.}" && pwd)"
DEV_LABEL=""
if [ "$DEV" = 1 ]; then
  DEV_LABEL="dev $(git rev-parse --short=7 HEAD)"
  OUT="$OUT_DIR/$NAME-v${VER}-dev-$(git rev-parse --short=7 HEAD).zip"
else
  OUT="$OUT_DIR/$NAME-v${VER}.zip"
fi
rm -f "$OUT"

# Everything EXCEPT dev-only files. What's left is exactly what ships.
# The `.*` / `*/.*` excludes drop ALL hidden files — not just .git, but local
# dev state (.claude, .playwright-mcp, .superpowers) that a clean CI checkout
# never has but a local build would otherwise bake into the store package.
EXCLUDE=(-x "tools/*" -x "docs/*" -x "*.md" -x ".gitignore" -x ".git/*" -x ".github/*" -x "build.sh" -x "build/*" -x "service/*" -x "subvibe-*/*"
  -x "icons/icon.svg" -x ".*" -x "*/.*" -x "*.zip" -x "*.files.sha256" -x "*.DS_Store" -x "**/.DS_Store")
# The store package doesn't carry the Claude Code bridge's installer and host.
[ "$STORE" = 1 ] && EXCLUDE+=(-x "bridge/*")
# Reproducible: the selected files are staged, the edition's changes written over them, and the zip is made
# from the sorted list with one date for every file (the commit's) and fixed permissions, so the same source
# gives the same zip on any machine. Beside it, <zip name>.files.sha256: every file's SHA-256, the list
# tools/verify/verify.mjs and `shasum -a 256 -c` check an install against.
WORK=$(mktemp -d)
TMP="$WORK/pkg"; mkdir "$TMP"
zip -r -X -q "$WORK/sel.zip" . "${EXCLUDE[@]}"
unzip -q "$WORK/sel.zip" -d "$TMP"
EPOCH="${SOURCE_DATE_EPOCH:-$(git log -1 --format=%ct 2>/dev/null || echo 1700000000)}"

if [ "$STORE" = 1 ] || [ "$FIREFOX" = 1 ] || [ "$DEV" = 1 ]; then
  STORE="$STORE" FIREFOX="$FIREFOX" DEV_LABEL="$DEV_LABEL" python3 - "$TMP" <<'PY'
import json, sys, os, re
tmp = sys.argv[1]
store, firefox = os.environ["STORE"] == "1", os.environ["FIREFOX"] == "1"
with open("manifest.json") as f:
    m = json.load(f)

if store:
    # The store edition asks for nothing the extras need, so an update from the
    # last store version adds no permission and no site, and Chrome has nothing
    # new to ask the people who already use it.
    #   nativeMessaging: the Claude Code bridge.  contextMenus, scripting,
    #   activeTab, optional <all_urls>, the three shortcuts: Shot, Clip, Simplify.
    #   TMDb, Fandom, Wikidata: cast photos on the story board.
    #   tips.nimanou.com (externally_connectable): shared tips.
    #   X and LinkedIn Learning: subtitles there stay in the full edition for now
    #   (new sites are a new permission prompt for everyone already installed).
    drop_perms = {"nativeMessaging", "contextMenus", "scripting", "activeTab"}
    drop_hosts = {
        "https://api.themoviedb.org/*", "https://image.tmdb.org/*", "https://*.fandom.com/*", "https://www.wikidata.org/*",
        "https://x.com/*", "https://*.x.com/*", "https://twitter.com/*", "https://*.twitter.com/*",
        "https://www.linkedin.com/learning/*", "https://dms.licdn.com/*",
    }
    m["permissions"] = [p for p in m["permissions"] if p not in drop_perms]
    m["host_permissions"] = [h for h in m["host_permissions"] if h not in drop_hosts]
    for k in ("optional_host_permissions", "externally_connectable", "commands"):
        m.pop(k, None)
    scripts = []
    for c in m["content_scripts"]:
        c["matches"] = [x for x in c["matches"] if x not in drop_hosts]
        if c["matches"]:
            scripts.append(c)
    m["content_scripts"] = scripts
    # Fonts are only loaded by the subtitles on the video sites; the marker stays; the
    # Shot and Simplify stylesheets go.
    sites = sorted({re.match(r"https://[^/]+", x).group(0) + "/*" for c in scripts for x in c["matches"]})
    war = []
    for w in m.get("web_accessible_resources", []):
        if w["resources"] == ["fonts/*"]:
            war.append({"resources": ["fonts/*"], "matches": sites})
        elif w["resources"] == ["marker.png"]:
            war.append(w)
    m["web_accessible_resources"] = war
    # The one changed line of code: the edition's name.
    with open("shared/edition.js") as f:
        src = f.read()
    assert src.count('const NAME = "full";') == 1, "shared/edition.js: the NAME line moved"
    os.makedirs(os.path.join(tmp, "shared"), exist_ok=True)
    with open(os.path.join(tmp, "shared", "edition.js"), "w") as f:
        f.write(src.replace('const NAME = "full";', 'const NAME = "store";'))

if os.environ.get("DEV_LABEL"):
    # A test build of a branch, not a release: the popup shows e.g. "v1330.6 dev a52c5c3".
    m["version_name"] = m.get("version_name", m["version"]).split(" · ")[0] + " " + os.environ["DEV_LABEL"]

if firefox:
    #  • background: event-page "scripts" alongside "service_worker" (the MDN
    #    cross-browser pattern — Firefox ≥121 starts the event page, Chrome the worker)
    #  • browser_specific_settings: required gecko id + min version (128 = MV3 on
    #    Android + world:MAIN content scripts), and gecko_android for the AMO listing
    m["background"] = {
        # Event pages can't importScripts (worker-only API) — list the shared pure
        # modules explicitly; they attach to globalThis, so background.js sees the
        # same SV_* globals the Chrome worker gets via its (guarded) importScripts.
        "scripts": ["shared/edition.js", "shared/livemodel.js", "shared/pricing.js", "shared/leitner.js", "shared/stopwords.js", "shared/vocab.js", "shared/simplify.js", "shared/shot.js", "shared/cli.js", "shared/dossier.js", "shared/tmdb.js", "shared/keycheck.js", "shared/skill.js", "background.js"],
        "service_worker": "background.js",
    }
    m["browser_specific_settings"] = {
        "gecko": {"id": "subvibe@nimanou.com", "strict_min_version": "128.0"},
        "gecko_android": {},
    }
    # Strip the Chrome-only manifest bits Firefox warns on: the offscreen + tabCapture
    # permissions (both gated behind hasOffscreen in background.js, so live audio is
    # Chrome-only regardless), and version_name (a Chrome-ism — Firefox uses "version").
    m["permissions"] = [p for p in m["permissions"] if p not in ("offscreen", "tabCapture")]
    m.pop("version_name", None)

with open(os.path.join(tmp, "manifest.json"), "w") as f:
    json.dump(m, f, indent=2, ensure_ascii=False)
    f.write("\n")
PY
fi

SUMS="${OUT%.zip}.files.sha256"
EPOCH="$EPOCH" python3 - "$TMP" "$SUMS" <<'PY'
import hashlib, os, sys
root, sums = sys.argv[1], sys.argv[2]
t = int(os.environ["EPOCH"]) // 2 * 2  # zip keeps even seconds
files = []
for d, dirs, fs in os.walk(root):
    os.chmod(d, 0o755)
    for f in fs:
        p = os.path.join(d, f)
        os.chmod(p, 0o644)
        os.utime(p, (t, t))
        files.append(os.path.relpath(p, root).replace(os.sep, "/"))
files.sort()
with open(os.path.join(root, "..", "list"), "w") as f:
    f.write("\n".join(files) + "\n")
with open(sums, "w") as f:
    for p in files:
        with open(os.path.join(root, p), "rb") as g:
            f.write(hashlib.sha256(g.read()).hexdigest() + "  " + p + "\n")
PY
(cd "$TMP" && TZ=UTC zip -X -D -q "$OUT" -@ < "$WORK/list")
rm -rf "$WORK"

echo "✓ Built $OUT"
echo "  SHA-256 $(python3 -c 'import hashlib,sys;print(hashlib.sha256(open(sys.argv[1],"rb").read()).hexdigest())' "$OUT")"
echo "  per-file list: $(basename "$SUMS")"
if [ "$STORE" = 1 ]; then
  echo "  Store edition: upload this one to the Chrome Web Store."
else
  echo "  Full edition, for the GitHub release. The Chrome Web Store gets ./build.sh --store."
fi
echo ""
echo "Contents (manifest.json must be at the root):"
unzip -l "$OUT" | awk 'NR>3 && $4!="" {print "   "$4}' | grep -v '^   ----' | head -40
echo ""
echo "$(unzip -l "$OUT" | tail -1 | awk '{print $2}') files. No build step — these are the same files as the source."
