# Next session: Live's own voice, in sync on a recorded video

Written 2026-12-04 from the operator's words that day. Task 1 was built on 2026-12-06 (branch
`live-voice-replay`, see "Built" below); tasks 2 and 3 are not.

## Built 2026-12-06 (task 1)

- `shared/livevoice.js` (tests: `tools/tests/livevoice.test.mjs`): the video clock with seeks as epochs,
  the voice cut into sentences at 400 ms of output silence, each sentence placed at the video time of
  its speech onset (or the one it continues, or its first voice minus the measured lag), heard ranges,
  and what to play now with the − / + nudge.
- `content/common.js` `liveClockSend`: while Live runs, the tab sends the video's time, rate and paused
  state twice a second and on play, pause, seek and rate change, with the per-video nudge
  (`clipOverrides[base].liveVoiceShift`). The background relays it from the Live tab only.
- `offscreen-live.js` `kv*`: the replay player lives in the capture page, not the content script: Chrome
  mutes a captured tab, so a voice played in the page would only come out through the delayed
  passthrough. Sentences are kept as Opus 24 kbit/s (WebCodecs; PCM16 where there is no encoder) in
  the `audio` store under `<base>:live:<target>#<video ms>`, heard ranges under `…:ranges`. In a heard
  part: the kept voice plays on the picture, the original's delay goes to 0, nothing is uploaded, and
  after 20 s the session to Google is closed. It opens again where the video was never heard (one
  handshake). Live streams and the microphone path are as before.
- Popup: the Earlier / Later row in the Live card (shows while kept voice plays), Live's own "Original
  volume" (it borrowed Film mode's greyed slider), plainer "Original sound" choices, "Forget it" for this
  video's kept voice, the debug line in words. Film mode's fold is now "Read the subtitles aloud".
  Library: "N min Live voice kept" per video, with a delete button.
- Checked: node tests, `measure-popup.mjs` (no new findings except the 16 px slider every slider has),
  `tools/live-voice/lab-check.mjs` (real Opus encode, store, decode; starts within 3 ms of the video
  time; seek resumes inside a sentence; nudge; no Google connection while covered). Not checked by me:
  the tab's clock on a real site, and placement with the real model (the operator's ear test).

Still open from task 1: the line shown on replay is the voice's words around that sentence, cut by
time, so a few words can fall into the neighbour; a video watched only with Live (no subtitles cached)
does not appear in the Library list; no total size cap.

## What went wrong

The store review of 2026-10-01 said:

> the translated speech noticeably lags behind the video, and there is no Live
> Translate sync adjustment. A cue-based or look-ahead buffered mode for films
> would make a huge difference.

We answered with two things (plan `2026-10-03-reported-issues.md`, phases 3 and 4).
"Original sound" delays the original audio so it matches the voice, which leaves
both about 3 s behind the picture. Film mode is a different voice (TTS reading the
subtitles), without the speaker's tone.

The operator's reading, which is the brief now: the lag itself is natural (a human
interpreter has it too, and it depends on the connection). What the reviewer wanted
is to move the voice the way a subtitle track can be nudged, and it has to be the
same Live voice. Film mode is not that answer. He said not to change Film mode now.

## Task 1: keep Live's voice, replay it on the picture

Operator's decision (2026-12-04): "if it can be done, I'm OK", and in his own
summary: a clip plays through once, the second time it is in sync and needs no
internet and no model.

What has to be true when it is done:

1. While Live runs on a recorded video, the voice is kept on the device, tied to
   the video's own time.
2. Any part that was already heard plays back on the picture, without a provider
   call. That covers a second viewing and also a rewind during the first one.
3. A − / + control moves the stored voice earlier or later, like the subtitle
   sync nudge, and the choice is remembered per video.
4. Parts never heard still go through Live as today (with its lag), and get stored.
5. Live streams (no fixed timeline) keep today's behaviour.

Facts read in the code on 2026-12-04 (`dev` 44ce5b7):

- The voice arrives in `scheduleLiveAudio` (`offscreen-live.js:378`) as raw PCM16
  pieces at 24 kHz that our own code schedules. So it can be kept before it is
  played.
- `offscreen-live.js` knows nothing about the video's time: no `currentTime`, no
  pause, no seek. The content script (`content/common.js`, `LIVE_STATE` at 4357)
  has the video. The time link between the two has to be built.
- The same file already pairs a speech onset in the tab's sound with the first
  voiced piece that answers it, to measure the lag (`lvLag`, lines 30 to 34 and
  404 to 414).
- IndexedDB `copilot-subs` has an `audio` store with get, put, keys and
  delete-by-prefix (`background.js:245` to `290`), used by Film mode.
- `content/dub.js` already plays stored audio at set video times over the
  quietened original and follows pause and seek.
- Raw, the voice is 172.8 MB per hour (24 000 samples × 2 bytes × 3600 s). Opus at
  24 kbit/s would be about 11 MB per hour (arithmetic, not measured).

Design I'd start from (my proposal, none of it tried):

- Store the voice per utterance, not as one long recording. Each utterance gets
  the video time at which its source speech began, taken from the onset detector,
  so placement does not hang on one average lag for the whole film.
- The content script reports the video's time, rate and paused state with a
  wall-clock stamp; the offscreen page stamps onsets and pieces with the same
  clock.
- Compress before storing (WebCodecs `AudioEncoder` or a `MediaRecorder` on the
  output). Key by video, target language and model. Count it in the Library's
  size and delete it with the video's other data.
- Playback goes through the scheduler in `content/dub.js`, fed with the stored
  utterances instead of TTS. Read that file before deciding.

Not known until tried:

- How precisely an utterance lands on the picture with the real model. The lab
  has no Gemini key, so this is the operator's ear test with his key.
- Whether onset and answer pair up cleanly in fast dialogue, where the model
  merges or splits sentences.
- A translated sentence longer than its slot overlaps the next one.
- Pause, seek and speed changes while recording.

Acceptance, by the operator's ear on a YouTube talk and on one film scene: on the
second viewing the Live session is not running (no call to Google) and the voice
starts within about 0.3 s of the speaker; the nudge moves it; rewinding 30 s
during a first viewing replays the stored voice on the picture.

## Task 2 (experiment, after task 1): a short wait instead of a full first viewing

The operator's ideal: wait 30 to 60 seconds and be in sync on the first viewing,
without playing the whole video once.

Pausing cannot do it. The model hears only what the tab plays, so a paused video
gives it nothing to get ahead on. The voice has to be produced once from sound the
model has heard.

The one route I see: a second, hidden playback of the same video runs some seconds
ahead of the viewer, the model listens to that one, and the viewer's tab plays the
stored voice (task 1's player). The wait is then only the head start. This is the
reviewer's "look-ahead buffered" mode.

To find out, on YouTube first:

- Can the extension capture the sound of a tab the user did not invoke it on
  (`tabCapture.getMediaStreamId` with a `targetTabId`)?
- Does a background tab keep playing at normal speed?
- Do Netflix and Prime Video allow the second playback at all? I expect not.
- Does Google's Live model accept sound faster than real time? Read their docs.

If the first two fail, say so and stop; task 1 stands on its own.

Open for the operator: whether he wants a "prepare the voice first" button (the
video runs once without him, as long as the video is) in case the short wait does
not work.

## Task 3: audio description for blind viewers

What the operator wanted from the start (2026-12-04): for blind viewers, a voice
that says what happens in the scenes without speech, so they can follow the story.

First sketch, untried: a silent stretch is a gap between subtitle cues; frames
come from the tab capture Live already uses; a vision model on the user's Google
key writes one or two sentences in his language; TTS speaks them in the gap;
cached per video. Known limits: Netflix and Prime Video give black frames, and a
first viewing describes a few seconds late. A blind user also needs a keyboard
start and a popup that works with a screen reader.

Open for the operator: does the subtitle dub stay beside it? My view is yes, a
blind viewer of a foreign film needs both.

## Smaller things

- After task 1 ships: reply to the reviewer in the store dashboard, and say what
  Live's sync does in the store listing (`tools/store-listing.md`). The listing
  still carries the old Film mode sentence; the README line was reworded on `dev`
  44ce5b7 and is not on `main` yet.
- From the notes of 2026-12-03, not rechecked today: OpenAI's voice model for Film
  mode goes off on 2027-01-06, and the listening captions use a beta Realtime
  interface that may already be gone.

## Next: Live's words through the subtitle engine (operator's question, 2026-12-06)

He asked whether Live's subtitles could be shown by our own subtitle engine instead of a second display path,
"because we are repeating everything". Today Live has its own: row fitting and clause turns (liveFitStep),
word highlight (liveSung*), idle hide, pause and seek handling, and on replay its own paging by time
(offscreen-live.js kvShowLine, shared/livevoice.js lineAt). The engine (content/common.js runCueListMode)
already does all of that for timed cues, plus style, Learn, word tips, the board and SRT export.

Proposed, not built:
1. Kept lines become cues on the video's timeline: each finished turn {v, end, orig, text} split into sentences,
   times spread by length (as estimateUnits does), saved per video like a translated track ("Live" source).
2. Where the playhead is in a kept part (kv.covered), the engine shows those cues at video time; the kept voice
   is placed at the same times, so text and voice match. kvShowLine, lineAt paging and the paused/seek special
   cases for replay go away; style, karaoke, pause, seek, nudge and Learn come from the engine.
   The nudge must move both: the engine's syncOffset for the text, liveVoiceShift for the voice (one control).
3. The first viewing cannot be on the video's timeline (the words arrive one lag after the speech), so it stays a
   growing line, but drawn by the engine's line renderer, keeping only the feed (growing text) Live-specific.
4. Later: a video opened again without pressing Live could show its Live track as ordinary subtitles.
Risks: turn-to-sentence timing is estimated; switching between kept cues and the growing line at a range's edge.

### Built 2026-12-06 (steps 1 and 2)

- Step 1: the kept `:lines` stay the stored form (no second copy). `shared/livevoice.js cuesOf(lines, items, ranges)`
  turns the heard ones into cues `{startMs, endMs, text (spoken), tr}`: the translated words cut into pages of about
  90 characters (`pages`), the spoken words cut at the same share of the line, snapped to a sentence or clause end
  nearby (`cutAt`), and each page timed through the kept voice's own sentences (items `{v, ms}`), so a page never
  starts in a silence between two of them; with no kept voice, by length over the line's span. The last page of a
  line is held 1.5 s, cut short by the next line.
- Step 2: `offscreen-live.js kvSendKept` sends `LIVE_KEPT {covered, target, cues}` to the tab (background relays it)
  when the playhead enters a kept part, when a line is added, every 10 s while there (a reloaded tab), and
  `{covered: false}` on leaving. The tab (`content/common.js liveKeptStart`) runs the subtitle engine
  (`runCueListMode` with `opts.kept`) on those cues: Live's language as the one translated row, the person's
  "show original" choice, each cue its own group (they carry their own translation), no cache read or write, no
  Dub, no story board (it would open and close at every edge of a kept part and resize the player; with it off no
  tips or recap call starts by itself), time = the video's + `-liveVoiceShift`, so Earlier / Later moves the line
  with the voice. Leaving the kept part tears it down and the first viewing's growing line comes back.
  Gone: `kvShowLine`, `lineAt`, the replay paging.
- Checked: node tests (431), `tools/tests/live-kept-harness` (new, 12 checks on the real content script: the kept cue
  at the video's time, karaoke, pause, seek while paused, the nudge, a line added while there, the growing line back
  after, no TRANSLATE and no CACHE_PUT), `tools/live-voice/lab-check.mjs` (18), `tools/tests/live-harness` (20; it
  had not loaded `shared/livevoice.js` since task 1, so 3 of its checks failed before this change).
- Not checked: a real site, his ear and eye. Known: settings changed per clip (clipOverrides targets / show original)
  apply to the kept lines only the next time the playhead enters a kept part; a word arriving in the 1 s while the
  growing line's rows are rebuilt at a kept part's end is dropped.
- Steps 3 and 4 not built.

