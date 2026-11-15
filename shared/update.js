// SubVibe — "a newer SubVibe is out" and "the Claude Code bridge is older than this SubVibe"
// (pure logic, node-testable; tools/tests/update.test.mjs). Attached to globalThis like shared/cli.js.
(function (g) {
  // Where a GitHub-zip install learns about new releases. The repo is public and the API
  // answers any origin (Access-Control-Allow-Origin: *), so the popup needs no host permission.
  const RELEASES = "https://api.github.com/repos/nuved/subvibe/releases/latest";
  const DAY = 24 * 3600 * 1000;

  // "v1330.6.0" / "1330.6" → [1330, 6, 0]; anything else → null.
  function parse(v) {
    const m = String(v || "").trim().match(/^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?$/);
    return m ? [+m[1], +(m[2] || 0), +(m[3] || 0)] : null;
  }
  // true when `latest` is a higher version than `current`.
  function newer(latest, current) {
    const a = parse(latest), b = parse(current);
    if (!a || !b) return false;
    for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
    return false;
  }
  // The GitHub release JSON → { version, url } when it is a newer, published, non-draft release.
  function fromRelease(rel, current) {
    if (!rel || rel.draft || rel.prerelease) return null;
    const version = String(rel.tag_name || "").replace(/^v/, "");
    if (!newer(version, current)) return null;
    const url = typeof rel.html_url === "string" && rel.html_url.startsWith("https://github.com/") ? rel.html_url : "https://github.com/nuved/subvibe/releases/latest";
    return { version, url };
  }
  // Only installs that can't update themselves are told: an unpacked folder (a GitHub zip).
  const canSelfUpdate = (installType) => installType !== "development";
  const due = (lastAt, now) => !(lastAt > 0) || now - lastAt > DAY || now < lastAt;

  // The bridge this SubVibe expects. Raise HOST_MIN when the extension starts sending the
  // bridge a message an older host doesn't know; the host's own VERSION must keep up.
  const HOST_MIN = 1;
  const hostOutdated = (v) => { const n = parseInt(v, 10); return !(n >= HOST_MIN); };

  g.SV_UPDATE = { RELEASES, DAY, parse, newer, fromRelease, canSelfUpdate, due, HOST_MIN, hostOutdated };
})(globalThis);
