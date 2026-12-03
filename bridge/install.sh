#!/usr/bin/env bash
# Installs the SubVibe -> Claude Code bridge (a native messaging host) for the browsers
# found on this Mac or Linux box: Chrome, Brave, Chromium and Edge (Firefox with --firefox). Needs Claude Code installed and logged in; nothing else (the host is Perl,
# which macOS and Linux already have). Run it again any time: it updates the host and
# adds the extension id to the ones already allowed.
#
#   From the folder:    bash bridge/install.sh <extension-id>
#   Without a folder:   curl -fsSL https://raw.githubusercontent.com/nuved/subvibe/<tag>/bridge/install.sh | bash -s -- --ref <tag> <extension-id>
#   Firefox:            bash bridge/install.sh --firefox
#   Remove it all:      bash bridge/install.sh --remove
#
# The popup (Keys -> Claude Code) shows the right line with this browser's id filled in.
set -euo pipefail

HOST_NAME="com.subvibe.claude"
HOST_DIR="$HOME/.subvibe"
HOST_FILE="$HOST_DIR/subvibe-claude-host.pl"
GECKO_ID="subvibe@nimanou.com"
RAW="${SUBVIBE_RAW:-https://raw.githubusercontent.com/nuved/subvibe}"
REF="main"
REMOVE=0
FIREFOX_TOO=0
IDS=()

while [ $# -gt 0 ]; do
  case "$1" in
    --ref) REF="${2:-}"; shift 2 ;;
    --remove|--uninstall) REMOVE=1; shift ;;
    --firefox) FIREFOX_TOO=1; shift ;;
    -h|--help) sed -n '2,13p' "${BASH_SOURCE[0]:-/dev/null}" 2>/dev/null || true; exit 0 ;;
    *)
      if [[ "$1" =~ ^[a-p]{32}$ ]]; then IDS+=("$1"); shift
      else echo "error: '$1' isn't an extension id (32 letters a-p, shown in the SubVibe popup under Keys)." >&2; exit 2; fi ;;
  esac
done
[[ "$REF" =~ ^[A-Za-z0-9._/-]+$ ]] || { echo "error: bad --ref" >&2; exit 2; }

# Each browser's own folder for native messaging hosts, if that browser is installed here.
case "$(uname -s)" in
  Darwin)
    AS="$HOME/Library/Application Support"
    CHROMIUMS=("$AS/Google/Chrome" "$AS/Google/Chrome Beta" "$AS/Google/Chrome Canary" "$AS/BraveSoftware/Brave-Browser"
      "$AS/Chromium" "$AS/Microsoft Edge")
    FIREFOX="$AS/Mozilla"; FFHOSTS="$FIREFOX/NativeMessagingHosts" ;;
  Linux)
    C="${XDG_CONFIG_HOME:-$HOME/.config}"
    CHROMIUMS=("$C/google-chrome" "$C/google-chrome-beta" "$C/BraveSoftware/Brave-Browser" "$C/chromium" "$C/microsoft-edge")
    FIREFOX="$HOME/.mozilla"; FFHOSTS="$FIREFOX/native-messaging-hosts" ;;
  *) echo "error: $(uname -s) isn't supported by this script yet (Windows keeps the bridge in the registry)." >&2; exit 1 ;;
esac

if [ "$REMOVE" = 1 ]; then
  for F in "${CHROMIUMS[@]/%//NativeMessagingHosts/$HOST_NAME.json}" "$FFHOSTS/$HOST_NAME.json"; do
    if [ -f "$F" ]; then rm -f "$F"; echo "removed: $F"; fi
  done
  for F in "$HOST_FILE" "$HOST_DIR/subvibe-claude-host.mjs"; do
    if [ -f "$F" ]; then rm -f "$F"; echo "removed: $F"; fi
  done
  echo "Done. ~/.subvibe/bridge.log is kept (your record of past calls); delete the folder if you don't want it."
  exit 0
fi

[ ${#IDS[@]} -gt 0 ] || [ "$FIREFOX_TOO" = 1 ] || { echo "usage: install.sh <extension-id>   (copy the whole line from the SubVibe popup: Keys -> Claude Code)" >&2; exit 2; }

PERL=/usr/bin/perl
[ -x "$PERL" ] || PERL="$(command -v perl || true)"
[ -n "$PERL" ] && "$PERL" -MJSON::PP -MIPC::Open3 -MIO::Select -e1 2>/dev/null \
  || { echo "error: this computer has no usable Perl (with JSON::PP). macOS and most Linux systems have it; install the 'perl' package and run this again." >&2; exit 1; }

CLAUDE_BIN="$(command -v claude || true)"
for c in "$HOME/.local/bin/claude" "$HOME/.claude/local/claude" /opt/homebrew/bin/claude /usr/local/bin/claude; do
  [ -z "$CLAUDE_BIN" ] && [ -x "$c" ] && CLAUDE_BIN="$c"
done
[ -n "$CLAUDE_BIN" ] || { echo "error: Claude Code isn't installed (no 'claude' command). Install it from https://claude.com/claude-code, run 'claude' once and log in, then run this again." >&2; exit 1; }
"$CLAUDE_BIN" --version >/dev/null 2>&1 || { echo "error: '$CLAUDE_BIN --version' failed. Open a terminal, run 'claude' once and log in, then run this again." >&2; exit 1; }

# The host: next to this script when run from the folder, else fetched from the same tag.
SRC=""
# Under `curl | bash` BASH_SOURCE is empty (or "."), so the current folder must not count:
# a file there named like the bridge would otherwise be installed instead of the download.
HERE=""
if [ -n "${BASH_SOURCE[0]:-}" ] && [ -f "${BASH_SOURCE[0]}" ]; then HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"; fi
if [ -n "$HERE" ] && [ -f "$HERE/subvibe-claude-host.pl" ]; then
  SRC="$HERE/subvibe-claude-host.pl"
else
  SRC="$(mktemp)"; trap 'rm -f "$SRC"' EXIT
  curl -fsSL "$RAW/$REF/bridge/subvibe-claude-host.pl" -o "$SRC" || { echo "error: couldn't download the bridge from $RAW/$REF" >&2; exit 1; }
fi
head -1 "$SRC" | grep -q '^#!/usr/bin/perl' && grep -q '__CLAUDE_BIN__' "$SRC" && "$PERL" -c "$SRC" >/dev/null 2>&1 \
  || { echo "error: the bridge file looks wrong ($SRC); nothing was installed." >&2; exit 1; }

mkdir -p "$HOST_DIR"
TMP_HOST="$HOST_FILE.new"
# The path goes into a single-quoted Perl string: its own quotes and backslashes are escaped.
CLAUDE_BIN="$CLAUDE_BIN" PERLBIN="$PERL" "$PERL" -pe 'BEGIN { ($c = $ENV{CLAUDE_BIN}) =~ s/([\\\x27])/\\$1/g } s{^#!/usr/bin/perl}{#!$ENV{PERLBIN}} if $. == 1; s{__CLAUDE_BIN__}{$c}g' "$SRC" > "$TMP_HOST"
"$PERL" -c "$TMP_HOST" >/dev/null 2>&1 || { rm -f "$TMP_HOST"; echo "error: the bridge didn't compile with the path to claude ($CLAUDE_BIN); nothing was installed." >&2; exit 1; }
chmod 755 "$TMP_HOST"
mv -f "$TMP_HOST" "$HOST_FILE"
rm -f "$HOST_DIR/subvibe-claude-host.mjs"   # the Node bridge this one replaces

# Write (or update) one browser's manifest, keeping every id already allowed there.
write_manifest() { # $1 = file, $2 = chromium|firefox
  IDLIST="${IDS[*]:-}" KIND="$2" HOSTF="$HOST_FILE" NAME="$HOST_NAME" GECKO="$GECKO_ID" "$PERL" -MJSON::PP -e '
    my ($f) = @ARGV; my $old = {};
    if (open my $fh, "<", $f) { local $/; $old = eval { decode_json(<$fh>) } || {}; }
    my $m = { name => $ENV{NAME}, description => "SubVibe bridge to Claude Code on this computer (translate with your own Claude subscription)", path => $ENV{HOSTF}, type => "stdio" };
    if ($ENV{KIND} eq "firefox") { $m->{allowed_extensions} = [$ENV{GECKO}] }
    else {
      my %seen; my @o = grep { !$seen{$_}++ } (@{ $old->{allowed_origins} || [] }, map { "chrome-extension://$_/" } split / /, $ENV{IDLIST});
      $m->{allowed_origins} = \@o;
    }
    open my $out, ">", "$f.new" or die "cannot write $f\n"; print $out JSON::PP->new->pretty->canonical->encode($m); close $out; rename "$f.new", $f or die;
  ' "$1"
}

N=0
for B in "${CHROMIUMS[@]}"; do
  [ ${#IDS[@]} -gt 0 ] && [ -d "$B" ] || continue
  mkdir -p "$B/NativeMessagingHosts"; write_manifest "$B/NativeMessagingHosts/$HOST_NAME.json" chromium
  echo "browser: $B"; N=$((N + 1))
done
# Firefox only when asked (the Firefox build's popup adds --firefox): its manifest names the
# add-on by id, so writing it for a Chrome user would only widen who may start the bridge.
if [ "$FIREFOX_TOO" = 1 ] && [ -d "$FIREFOX" ]; then
  mkdir -p "$FFHOSTS"; write_manifest "$FFHOSTS/$HOST_NAME.json" firefox
  echo "browser: $FIREFOX (Firefox)"; N=$((N + 1))
fi
[ "$N" -gt 0 ] || { echo "error: found no supported browser profile folder under your home folder. Open your browser once and run this again." >&2; exit 1; }

echo "bridge: $HOST_FILE (claude: $CLAUDE_BIN, perl: $PERL)"
echo "Done. In SubVibe: Keys -> Claude Code -> Test."
