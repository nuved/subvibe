# The full edition

Everything in the store edition, plus the tools that need more permissions or are still young.
It's free, from the same source. Download `subvibe-v<version>.zip` from the
[latest release](https://github.com/nuved/subvibe/releases/latest) and install it as described in
[Install](install.md#the-full-edition).

## Story board (YouTube)

A board beside the video, above the suggestions: every chunk of the subtitles with its
translation, following the playhead. Press ﹖ (or *Explain* on the playing chunk) for the tips: the
passage put simply in its own language, grammar, and the key words with level, part of speech and
forms, coloured by word class.

Click a sentence number to hear it, *Repeat* ↻ to loop a chunk, 1× to listen slower, ＋ to save a
word to your Leitner boxes. "Subtitles on video: off" moves reading to the board, where the spoken
words light up. Cast photos come from TMDb and fan wikis. Explanations are cached per video and
can be shared with other learners (opt-in, tips.nimanou.com).

## Learn tab

The words you saved, in Leitner boxes, with the sentence you met them in. Level underlines on the
video mark words by CEFR level; words you've learned dim.

## Translated screenshots (Shot)

Right-click any page → *Screenshot with SubVibe*: the visible area, the full page, a dragged region
or one element, with the page's own text in your language, in the site's fonts and layout, right to
left where needed. Edit a translation and shoot again, add a clean frame, then download, copy or
share. Shots stay on your device.

## Clip, Video to Skill, Simplify

Clip cuts a passage of a video with its subtitles. Video to Skill turns one or more clips into a
written skill, in the video's language and yours. Simplify rewrites a page's text in plain words.

## X and LinkedIn Learning

Subtitles on x.com and twitter.com post pages and in LinkedIn Learning courses.

## Claude Code instead of an API key (macOS and Linux)

Translations, tips and Study cards can run on your own Claude subscription through Claude Code
instead of an API key. A browser can't install a program by itself, so it takes one line in
Terminal, once:

1. Install [Claude Code](https://claude.com/claude-code), run `claude` once and log in.
2. In the popup: **Keys → Claude Code → Copy**, paste the line into Terminal, press Enter.
3. **Test**, then choose *Claude Code* as the translation engine.

The line installs a small Perl bridge in `~/.subvibe/` (no Node needed) and registers it with the
browsers it finds. Every call is logged to `~/.subvibe/bridge.log`. Details and uninstall:
[bridge/README.md](../bridge/README.md).

## Why these aren't in the store

The store edition keeps the permissions its users already accepted, so an update never stops to
ask for something new. These tools need more (a program on your computer, screenshots of any page,
more sites) and change faster. `shared/edition.js` lists what each edition leaves out.
