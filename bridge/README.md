# SubVibe → Claude Code bridge

Translate subtitles and Shots with **Claude Code on your own computer**, on your existing Claude subscription, instead of an API key. The extension talks to a tiny local program (a browser *native messaging host*) that runs `claude -p` and returns the answer. Prompts, batching, caching and the Activity log are the same as with an API key.

It's optional. SubVibe works without it, with an OpenAI, Anthropic or Google key.

## Install (macOS, Linux)

1. Install [Claude Code](https://claude.com/claude-code), run `claude` once and log in.
2. In SubVibe: **Keys → Claude Code → Copy**, paste the line into Terminal and press Enter.
3. Back in SubVibe: **Test**, then pick *Claude Code* as the translation engine.

The line looks like this (the popup fills in your browser's extension id and the version's tag):

```bash
curl -fsSL https://raw.githubusercontent.com/nuved/subvibe/v1330.8.0/bridge/install.sh | bash -s -- --ref v1330.8.0 <extension-id>
```

From a downloaded SubVibe folder the same script runs as `bash bridge/install.sh <extension-id>`.

**Or let Claude Code do it.** If you'd rather not paste into Terminal, run this inside Claude Code:

```
/plugin install subvibe-bridge --marketplace nuved/subvibe
```

then ask *"connect SubVibe to Claude Code"* and paste the line (or just the id) from the popup when it asks. The plugin's skill runs the same `install.sh`.

What it does, and nothing else:
- copies `bridge/subvibe-claude-host.pl` to `~/.subvibe/` with the path to your `claude` written in;
- the host (version 3) also passes board frames to Claude Code for SubVibe skills;
- writes `com.subvibe.claude.json` into the `NativeMessagingHosts` folder of each browser it finds (Chrome, Brave, Chromium, Edge; Firefox only with `--firefox`), allowing only SubVibe to start it. Running it again for another browser adds that browser's id instead of replacing the first.

It needs no Node and no Python: the host is Perl, which macOS and Linux already have.

Windows: not automated yet (the host is registered in the registry there).

## What the host does

- `{type:"ping"}` → `claude --version`, and the bridge's own version (the popup asks for a reinstall when it's older than the extension expects).
- `{type:"chat", system, prompt, model, schema}` → `claude -p --output-format json --no-session-persistence --tools "" …`, stdin = the prompt. The CLI's JSON envelope is returned verbatim; `shared/cli.js` parses it.
- No tools: the CLI only answers. No files are read or written. Each call is a fresh, unsaved session, run from `~/.subvibe` with no MCP servers and no user settings (634 input tokens per line instead of ~98,000).

## Seeing it work

Every call appends one line to `~/.subvibe/bridge.log`:

```
2026-11-15T16:59:11Z chat ok claude -p model=claude-haiku-5-5 in=2 out=14 cache_r=0 cache_w=3442 ms=6190 prompt_chars=30
```

`tail -f ~/.subvibe/bridge.log` while translating: a line per batch means SubVibe is using Claude Code on this computer.

## Cost

Calls run on your Claude subscription's usage, not on a metered key. The Activity view shows them as *included*.

## Uninstall

```bash
curl -fsSL https://raw.githubusercontent.com/nuved/subvibe/main/bridge/install.sh | bash -s -- --remove
```

or `bash bridge/install.sh --remove` from the folder. It removes the host and every browser's `com.subvibe.claude.json`, and keeps `~/.subvibe/bridge.log`.
