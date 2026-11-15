# The Now box: the players take the space — DRAFT D, awaiting the operator's confirmation (2026-09-04)

Mock: https://claude.ai/code/artifact/70695ff2-4730-4894-83d6-bc6233497eee (D on top; A, B, C from the first round below it).

## What is wrong today

The Now box has one text slot. It holds the scene description while a chunk is explained, the "story so far" while it is not, the last scene between chunks, and the next line under it. Every one of those replaces the other, so the reader sees the box change for reasons that have nothing to do with the story. The operator's words: "there is a flashing into all elements", "all things can be changed again" under the pointer, and the place and description of silent parts "should be shown somehow to not conflict and cause the changes [to] the transcript of players". On the first mock the operator asked to drop the scene paragraph and give its space to the players, asked what the cards carry ("what players said?") and whether they help with difficult lines, and asked why four faces were listed with no line.

## The shape (D)

The Now section holds one text column and the picture. No faces column: the speaker is on the card, everyone the story has met stays in the People section, so nobody is listed without a line.

**Top line** — the time ("Now · 22:10") and, at the other end, the place in teal: where this happens, in the tips language, named by the model once per scene (new field, below). No place line at all for chunks explained before the field existed; the top line then carries the time only.

**The speaking card** (soft panel) — three things:
1. The face and name of who says the sentence under the playhead, with the red ring and the word "speaking". They change with the sentence (text and one background image, no fade).
2. The line they said, in the tips language: the overlay's own translation of that sentence (`unitTr`, the per-cue `cue.t[tg]` store the translator fills — content/common.js 1082/1126–1142/1710). While a cue is not translated yet, the original sentence shows in its place and is replaced when the translation lands.
3. "Put simply" under it: the passage retold in easy English (the explanation's `simple` field, A2 words, the idea not the wording), one line, muted, with a small teal "Put simply" tag. Per chunk.

**The next card** — the next chunk's first sentence, dimmed, with its speaker's face and "next · m:ss". Per chunk. (A reviewer flagged the verbatim preview as a possible spoiler in drama; the operator asked for the coming line on 2026-09-04 and it stays. If it ever bothers, showing only the next speaker is a one-line change.)

**When nobody speaks** (no chunk under the playhead for 2.5 s, or before the first line) — the same card space shows the scene card instead: the chunk's scene sentence (what is happening, who to whom, the mood) with "Put simply" under it, no face, and a "nobody speaks · m:ss" tag. Silence and dialogue never coexist, so the two homes time-share one space and the switch happens only where a line begins or ends. "Story so far" (the recap) shows here only when no scene exists yet for the chunk under the playhead.

**The picture** — unchanged: the chunk's frame beside the cards (128×72), click opens the Shot.

**No open state for the Now section.** Every reviewer and the operator read the hover growth as "things changing under the pointer". Everything is sized to be read at rest: line 15 px, Put simply 12.5 px, next line 13 px, faces 36/26 px. The identity and People sections keep their accordions.

## Data

Exists: per chunk `scene`, `who`, `spk[]`, `tr`, `simple`, `g`, `words` (background.js `EXPLAIN_SCHEMA`, prompt bullets at ~1144–1150); per sentence `ch.sentences[i].s` (original) and `.tr` (the cue translation, content/common.js `chunksNow`/`unitTr`); the sentence under the playhead is `ch.sentences[j].startMs <= t` (the match `markSpeaker` uses).
New: `place` on `EXPLAIN_SCHEMA` (string, required): "where this passage happens, ≤ 6 words in the tips language; repeat the previous passage's exact words while the place holds; empty when unknown". Cached explanations without it show no place line. The engine keeps `board.lastPlace` the way it keeps `board.lastScene`, so silence does not blank it.
Not needed: a per-sentence translation field on the schema (a reviewer proposed one; the per-cue store already carries the overlay's translations, and the original sentence covers the untranslated gap).

## What changes when (the in-place updater already shipped in d9d3466 stays the mechanism)

| Event | Speaking card | Next card | Top line | Picture |
|---|---|---|---|---|
| Playhead crosses a sentence | face, name, line (in place) | — | — | — |
| Chunk changes | line + Put simply; card fades in once | next line + face | time | frame when its shot exists |
| Chunk explained late (pump behind) | Put simply appears in place; face/name appear when `spk` lands | appears | place appears | — |
| Translation of the sentence lands | line swaps original → translation | — | — | — |
| Silence > 2.5 s | scene card replaces the speaking card (one fade) | stays | stays | last frame stays |
| Place changes | — | — | place text | — |
| Pointer rests on the section | nothing | nothing | nothing | nothing |

## Height (136 px strip, 118 px inner)

Top line 12 + gap 3 + speaking card (header 14 + line 21 + Put simply 17 + padding 10 = 62; a two-line quote adds 21) + gap 3 + next card (header 13 + line 18 = 31) = 111 px, 132 px with a two-line quote. The cards column clips at the bottom (`min-height: 0; overflow: hidden`) so a rare long quote trims the next card rather than pushing the strip; the quote itself clamps at 2 lines.

## Reviews folded in (three reader agents, 2026-09-04)

- Learner and designer: the hover state resized the title column, the People rail, the frame and the type at once — removed for the Now section.
- Learner and designer: one person drawn three times (row avatar, scene faces, People stack) and "speaking" marked three times — the faces column is gone; the ring and the word remain (the word exists because the ring alone was missed before).
- Engineer: one row per sentence overflows 4-sentence chunks in a 118 px box — D shows one sentence at a time (now + next), as today.
- Engineer: the `place` field is missing — added above; `board.lastPlace` mirrors `lastScene`.
- Engineer: per-sentence translations "do not exist" — checked against the code: they are the overlay's cue translations, filled by the translator (see Data). No schema change.
- Designer: in A the picture sat with the faces, not with the scene — in D the picture sits beside the one column that holds both the quote and, in silence, the scene.
- Learner: the next line may spoil a beat — kept by the operator's earlier ask; noted as a one-line switch.

## Not in scope

Original-language lines on the card (the overlay shows them on the video), a taller strip, TMDb photos, Harald's wrong wiki page, the People section.

## Acceptance

- Node tests (shared/dossier.js): `sentenceAt(ch, t)` (which sentence is under the playhead), the card model `nowCard(ex, ch, t, tr)` → `{name, line, simple, tag}` including the untranslated fallback, and the place carry-over.
- In the operator's Brave: a 60 s DOM sample while a dialogue plays shows the speaking card's name and line changing at sentence starts, "Put simply" and the next card changing only at chunk boundaries, one `svs-in` fade per chunk, and no change of any kind while the pointer rests on the section.
