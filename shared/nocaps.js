// SubVibe — what the overlay says when a video gives it no captions (pure, node-testable;
// tools/tests/nocaps.test.mjs). This is not an error: most such videos simply have none, and
// the rest only need the player's CC switched on. One short line, said once per video.
(function (g) {
  // What is known about the video's captions:
  //   "off"      there are captions (the site's track list, a text track, a CC button), none is on
  //   "none"     the site's own track list came back empty
  //   "unknown"  nothing says either way
  // tracks: how many the site lists, null when it wasn't asked or didn't answer.
  function state(k) {
    k = k || {};
    if (k.tracks > 0 || k.textTracks > 0 || k.ccButton) return "off";
    return k.tracks === 0 ? "none" : "unknown";
  }
  // live: a Google key is saved, so Live Translate can work from the sound instead.
  function line(st, o) {
    const live = !!(o && o.live);
    if (st === "off") return "Captions are off. Turn on CC in the player and SubVibe translates them.";
    const viaLive = "Live Translate, under the SubVibe icon, translates the sound instead.";
    if (st === "none") return "This video has no captions." + (live ? " " + viaLive : "");
    return "No captions found on this video. If the player has a CC button, turn it on." + (live ? " Or: " + viaLive : "");
  }
  // A player control that names captions, in the languages the supported sites use.
  const CC = /caption|subtitle|untertitel|sous-titres|subt[ií]tulo|sottotitoli|ondertitel|字幕|자막/i;
  const namesCaptions = (label) => CC.test(String(label || ""));
  g.SV_NOCAPS = { state, line, namesCaptions };
})(globalThis);
