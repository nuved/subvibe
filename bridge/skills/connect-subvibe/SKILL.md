---
name: connect-subvibe
description: Connect, update or remove the SubVibe browser extension's Claude Code bridge on this computer. Use when the user asks to connect SubVibe to Claude Code, set up or install the SubVibe bridge, make SubVibe use their Claude subscription, fix "Claude Code isn't connected" or "the bridge is out of date" in SubVibe, or remove the SubVibe bridge.
---

# Connect SubVibe to Claude Code

SubVibe is a browser extension for subtitles and language learning. It can translate through
Claude Code on this computer instead of an API key. A browser can't start programs by itself, so
a small bridge has to be installed once: `install.sh` in this plugin's folder (two levels above
this file, next to `subvibe-claude-host.pl`). It needs nothing but Perl, which macOS and Linux have.

## Connect or update

1. Get the extension id. The user finds it in SubVibe: click the SubVibe icon, open **Keys** (the
   gear), section **Claude Code**. The line shown there ends with the id: 32 letters from a to p.
   Ask the user to paste that line or just the id. Never guess an id or read browser profile files
   to find one. Run once per browser the user wants (Chrome and Brave have different ids).
2. Run the installer from this plugin's folder with the id:
   `bash "<plugin folder>/install.sh" <id>`
   It copies the bridge to `~/.subvibe/`, writes `com.subvibe.claude.json` for each browser it finds
   (Chrome, Brave, Chromium, Edge; Firefox when the line ends in `--firefox`) and prints what it did. Show the user its output.
3. If it fails, read the error out to the user; each one says what to do (Claude Code not logged
   in, no Perl, a bad id). Don't edit the files it writes by hand.
4. Tell the user: in SubVibe, **Keys → Claude Code → Test**. It should say "Connected". Then pick
   **Claude Code** as the translation engine on the Subtitles tab.

## Remove

`bash "<plugin folder>/install.sh" --remove` removes the bridge and every browser's
`com.subvibe.claude.json`. It keeps `~/.subvibe/bridge.log`.

## What the bridge does

Each SubVibe request runs `claude -p` with no tools, no MCP servers and no saved session, from
`~/.subvibe`, and returns the answer. Each call adds one line to `~/.subvibe/bridge.log`; the user
can `tail -f` it to watch translations go through. Windows isn't supported yet.
