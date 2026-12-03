// SubVibe — which edition this package is (pure, node-testable; tools/tests/edition.test.mjs).
//   full:  everything. The GitHub zip and a folder loaded from the repo.
//   store: the Chrome Web Store package: subtitles, styles, Live voice, Film mode and the
//          Library. The extras below are not offered and nothing of theirs runs.
// `./build.sh --store` writes "store" into the NAME line of its zip and trims the manifest;
// that line and the manifest are the only differences between the two packages.
(function (g) {
  const NAME = "full";
  // What the store package leaves out:
  //   bridge  translate through Claude Code on this computer (needs a program installed by hand)
  //   board   the story board beside the video, tips, the ? card, cast photos, shared tips
  //   learn   the Learn tab, word cards on the video, level underlines, the trainer
  //   shot    translated screenshots, frame + chunk, the Shots gallery, Simplify on a selection
  //   clip    clip recording, the clip editor, Video to Skill
  const EXTRAS = ["bridge", "board", "learn", "shot", "clip"];
  const make = (name) => {
    const store = name === "store";
    return { name: store ? "store" : "full", store, extras: EXTRAS.slice(), has: (f) => !store || !EXTRAS.includes(f) };
  };
  g.SV_EDITION = Object.assign(make(NAME), { make });
})(globalThis);
