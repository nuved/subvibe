# Store promo video

The Chrome Web Store listing takes a YouTube link as its promo video and shows
it before the screenshots. The 1330.5 video was made on 2026-12-04.

## Film

Sintel, the Blender open movie: Creative Commons Attribution 3.0, commercial
use allowed (read on durian.blender.org/sharing). The credit line must be in
the video: `© copyright Blender Foundation | durian.blender.org`. Official
upload: youtube.com/watch?v=eRsGyueVLvQ.

## Take

Live Translate needs the operator's keys, so the scene plays in his own
browser and he stages it himself: Translate mode, "Hear it in <language>"
running, the film large in the window. The agent never clicks there.

    node tools/store-video/record-take.mjs 600 10 Sintel <stop file>

A voice counts down, then CineForge (which must be running, with the project
for the video open) records that window with the Mac's sound until the stop
file is created. Run it in the background and create the file when the
operator says stop. Never a fixed short take: he asked for time
("I don't know why you are in rush"), and the good part is cut afterwards.

A lab browser cannot make the take: it has no keys, and the video site shows
its cookie wall there.

## Cut (CineForge bridge, AI tracks only)

- `place` the take on an AI video track, `trim` to the clean part.
- `setClipReframe` with a 16:9 window that holds only the film: no browser
  bars, tabs, site logo or other channels' thumbnails (the store rejected
  this listing once for naming video sites). "fill" stretches a window of
  another shape, so the window itself must be 16:9.
- A text lane (`addAITrack` kind text, `addText`, `setText`): a caption at
  the start and an end card with the credit line. `renderFrame` does not draw
  text clips; check them in the export.
- `exportTimeline` to `build/store-release-<version>/`, then look at frames
  of the exported file.

Putting the file on YouTube and the link into the listing is the operator's
step.
