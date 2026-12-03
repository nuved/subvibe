# SubVibe Skill — turn a clip, or a set of clips, into a Claude skill

Date: 2026-11-14 · Status: v1 built 2026-11-15 (see "As built" at the end)

## Goal

A video that explains something (a maths proof, a cooking technique, a Kubernetes walkthrough) becomes a skill
folder that Claude Code (or claude.ai) can load. Later, "use the eigenvectors skill to check my exercise" works,
because the skill holds the video's ideas in order, the board or slide images, and the equations written as text.

A skill comes from **one clip or a set of clips** (operator, 2026-11-14). Several clips can come from one video
or from different videos, such as lesson 3 and lesson 4 of a course.

## What the user sees

### 1. Marking what goes in

- **Recent clips strip** (the `#recent` row in the Clip editor; there is no separate Clips gallery yet): each clip
  thumbnail gets a checkbox. Once one is ticked, a bar appears: "2 clips selected · Make a skill".
- **Clip editor** (`clip.html`): a "Make a skill" button next to Export, for one clip.
- **While watching** (non-DRM sites only: YouTube, Udemy, LinkedIn Learning, DW, ZDF): the Record clip row
  in the popup gets a toggle, "Catch the board while recording". With it on, the recording also saves
  a still each time the picture changes (a new slide, a new line on the board). The toolbar shows
  "Board: 7 frames" while it runs.

On Netflix and Prime the button is missing. The tooltip says "Skills need video frames, and this site blocks them."

### 2. The skill page (new tab `skill.html`, the same big workspace as the Shot and Clip editors)

The left side lists the clips in order (drag to reorder, × to drop one). The right side shows the skill as it will read:

- **Name and when to use it**, prefilled: "eigenvectors-3b1b: use when explaining or checking eigenvectors,
  eigenvalues, or diagonalising a matrix". Both fields can be edited.
- **The ideas, in order**: one block per chunk of the clips. Each block has a short heading, the explanation
  in the video's own words (quoted lines with their timestamp), and the board frame from that moment.
- **Equations**: each frame that has maths on it shows the equation as text underneath (`A v = \lambda v`),
  rendered with KaTeX so it can be checked against the picture. Clicking it opens a text box to fix a wrong symbol.
- **Worked examples**: when the video works an example, it is pulled out into its own block, with its steps.
- Status line while it builds: "Reading 3 clips · 41 lines · 12 frames · writing equations 5/12".

Buttons at the top right:

- **Download skill (.zip)**: a folder to unzip into `~/.claude/skills/` or upload to claude.ai.
- **Add to Claude Code**: shown only when the Claude Code bridge is connected. It writes the folder into
  `~/.claude/skills/<name>/` and then says "Added. Start a new Claude Code session and ask for it by name."
  It asks before overwriting a skill with the same name.

### 3. Afterwards

- The Library gets a **Skills** list: name, how many clips, date, Open / Download / Remove.
- Editing a clip later (trim, new frames) shows "This clip is in 1 skill · Rebuild" on the skill page.

## The folder it writes

```
eigenvectors-3b1b/
  SKILL.md                  frontmatter (name, description) + the ideas in order, short
  references/
    concepts.md             each idea: explanation, quoted lines with timestamps, equations as LaTeX
    examples.md             worked examples, step by step
    concepts.fa.md          the same in the user's language, original lines quoted + translated
    examples.fa.md
    transcript.md           full original transcript per clip, timestamped, with the source URL
  assets/frames/
    01-0m42s.png …          board frames, named by clip order and time
```

`SKILL.md` stays short (Claude loads it whenever the skill matches). It names what the skill covers, lists the ideas
one line each, and points to `references/` for the detail.

**Languages (operator, 2026-11-15): both.** The skill is written in the video's own language: headings,
explanations, examples, name and description. Next to it sits a copy in the user's language (the tips language,
for example Persian), as `references/concepts.fa.md` and `references/examples.fa.md`. In that copy, the video's own
lines stay quoted in the original, with the translation under each one. Equations and frames are shared, not duplicated.
`SKILL.md` stays in the original language and says one line about the copy ("A Persian version of the concepts is in
references/concepts.fa.md").

On the skill page the right side gets two tabs, "English (original)" and "فارسی". Under the name field there's a checkbox,
"Also write it in Persian". It's on by default and hidden when the video is already in the user's language.
A set of clips in different languages is written in the language of the first clip; lines from the others are quoted as they are.

## How it works

- **Text**: the clip's cached cues (the original line `o`, timings) and its chunk tips, which `CLIP_TIPS` and the
  per-chunk Study data already produce. There's no new transcription: a clip without cached subtitles gets the
  same message the Clip editor already gives ("turn SubVibe subtitles on while watching, then re-record").
- **Frames**: during the recording, the canvas that clip-capture already draws is sampled twice a second.
  A frame is kept when it differs from the last kept one by more than a threshold (a downscaled diff, the
  same kind of measure `stylefit.js` uses for caption edges), and only after the picture has held still for
  ~1 s, so a half-drawn line on the board isn't kept. Frames go in a new `skillframes` IndexedDB store keyed by clip id + ms.
  For clips recorded before this ships, the skill page can pull frames from the stored WebM at each chunk boundary.
- **Equations and ideas**: one model call per clip with the chunk tips, the lines and the frames (vision), asking for
  ideas, equations as LaTeX, and worked examples as JSON. Then one call over all the clips' results to merge
  duplicates and order the ideas, plus the name and description. This goes through the provider already chosen
  (Claude BYOK, Claude Code bridge, OpenAI). The cost is shown before it starts ("about $0.04 with Sonnet 5.5").
- **Zip**: `shared/zip.js`, already used for exports.
- **Add to Claude Code**: a new bridge message `SKILL_WRITE {name, files}`. The host accepts only a name matching
  `^[a-z0-9-]{1,64}$`, writes only under `~/.claude/skills/<name>/`, rejects any file path with `..` or an absolute
  path, and caps the total size (20 MB). This is the first time the bridge writes to disk, so it gets a security review on its own.

## Scope

**v1:** skill from 1..N clips (clip editor button + gallery multi-select), board-frame capture during recording,
frames from older clips at chunk boundaries, equations as LaTeX with in-place fixes, zip download, Skills list in the Library.

**v1.1:** Add to Claude Code through the bridge (after its security review), Rebuild when a clip changes.

**Later:** a skill from a whole video without recording a clip (frames grabbed while you watch normally), and
adding a clip to an existing skill.

## Out of scope / decided

- No DRM sites: their frames come back black.
- Skills are personal. They never go through community tips or the share page; the transcript keeps the source URL.
- No new transcription engine: skills build on subtitles SubVibe already has.

## Risks to test first

1. Frame-change detection on a real 3Blue1Brown-style animation (constant motion) and a real chalkboard lecture
   (slow writing): too many frames or too few? Tune the threshold on both before building the page.
2. LaTeX quality from vision on a handwritten board vs. clean slides, checked on five real frames each.

## As built (v1, 2026-11-15)

- Frames come from the stored recording on the skill page (a muted 8× playback through SV_SKILLFRAMES),
  not during recording: no recording change, no toggle, and clips recorded before this work too.
- Equations show as editable LaTeX text (KaTeX rendering not vendored yet).
- Saved skills live in chrome.storage.local (`skill:<id>` + `skills` index) with the frames they use,
  not a new IndexedDB store, so no database version bump.
- Claude Code reads the frames through bridge v3 (`images` → `claude -p --input-format stream-json`);
  a v2 bridge ignores them and the page says to rerun the installer.
- Not built: "Add to Claude Code" (v1.1, needs its own security review), Rebuild, drag to reorder.
- Verified 2026-11-15 in Chrome for Testing with the real Claude Code (Haiku 5.5): a 100 s 3Blue1Brown clip,
  6 frames, 3 ideas with the matrices read from the frames, a Persian copy; the zip loaded by `claude -p`
  as a project skill and answered from it.
