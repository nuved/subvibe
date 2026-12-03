// SubVibe — the video sites it runs on, in one place (pure logic, node-testable). The popup's
// "Supported platforms" and the welcome page both show only the sites THIS package's manifest
// lists: the store package has no X and no LinkedIn Learning (build.sh --store). A hand-kept
// list on the welcome page once promised ARD, which SubVibe never ran on.
(function (g) {
  // [name, the tab's host, a string found in the manifest's content-script matches]
  const ALL = [
    ["YouTube", /(^|\.)youtube\.com$/, "youtube.com"],
    ["Netflix", /(^|\.)netflix\.com$/, "netflix.com"],
    ["Prime Video", /(^|\.)(primevideo\.com|amazon\.de)$/, "primevideo.com"],
    ["ZDF", /(^|\.)zdf\.de$/, "zdf.de"],
    ["DW", /(^|\.)dw\.com$/, "dw.com"],
    ["Udemy", /(^|\.)udemy\.com$/, "udemy.com"],
    ["X", /(^|\.)(x\.com|twitter\.com)$/, "//x.com"],
    ["LinkedIn Learning", /(^|\.)linkedin\.com$/, "linkedin.com"],
  ];
  const inPackage = (manifest) => {
    const matches = ((manifest && manifest.content_scripts) || []).flatMap((c) => c.matches || []).join(" ");
    return ALL.filter(([, , probe]) => matches.includes(probe));
  };
  g.SV_SITES = { ALL, inPackage };
})(globalThis);
