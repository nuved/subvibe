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

STORE=0; FIREFOX=0
for a in "$@"; do
  case "$a" in
    --store) STORE=1 ;;
    --firefox) FIREFOX=1 ;;
    *) echo "usage: ./build.sh [--store] [--firefox]" >&2; exit 2 ;;
  esac
done

VER=$(grep -m1 '"version"[[:space:]]*:' manifest.json | grep -oE '[0-9]+(\.[0-9]+)+')
NAME="subvibe"
[ "$STORE" = 1 ] && NAME="$NAME-store"
[ "$FIREFOX" = 1 ] && NAME="$NAME-firefox"
OUT_DIR="$(cd "${SUBVIBE_OUT_DIR:-.}" && pwd)"
OUT="$OUT_DIR/$NAME-v${VER}.zip"
rm -f "$OUT"

# Everything EXCEPT dev-only files. What's left is exactly what ships.
# The `.*` / `*/.*` excludes drop ALL hidden files — not just .git, but local
# dev state (.claude, .playwright-mcp, .superpowers) that a clean CI checkout
# never has but a local build would otherwise bake into the store package.
EXCLUDE=(-x "tools/*" -x "docs/*" -x "*.md" -x ".gitignore" -x ".git/*" -x ".github/*" -x "build.sh" -x "build/*" -x "service/*" -x "subvibe-*/*"
  -x "icons/icon.svg" -x ".*" -x "*/.*" -x "*.zip" -x "*.DS_Store" -x "**/.DS_Store")
# The store package doesn't carry the Claude Code bridge's installer and host.
[ "$STORE" = 1 ] && EXCLUDE+=(-x "bridge/*")
zip -r -X "$OUT" . "${EXCLUDE[@]}" >/dev/null

if [ "$STORE" = 1 ] || [ "$FIREFOX" = 1 ]; then
  TMP=$(mktemp -d)
  STORE="$STORE" FIREFOX="$FIREFOX" python3 - "$TMP" <<'PY'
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
    os.makedirs(os.path.join(tmp, "shared"))
    with open(os.path.join(tmp, "shared", "edition.js"), "w") as f:
        f.write(src.replace('const NAME = "full";', 'const NAME = "store";'))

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
  (cd "$TMP" && zip -r -X "$OUT" . >/dev/null)
  rm -rf "$TMP"
fi

echo "✓ Built $OUT"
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
