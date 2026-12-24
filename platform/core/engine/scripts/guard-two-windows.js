// The script of guard-two-windows.html, a file of its own: a shell's page runs only scripts
// from the shell root, not inline ones.
(() => {
  // Two app ids, defaulting to what a compositor with two windows mints: the
  // synthetic `app-N`, in the order the windows appeared. Not the clients'
  // xdg_toplevel.app_id — see spike-page.html, which is where that finding is
  // written down.
  const params = new URLSearchParams(location.search);
  const ids = [
    ["a", params.get("a") ?? "app-1"],
    ["b", params.get("b") ?? "app-2"],
  ];

  // A wrong app id does not fail — the browser holds an embed until that app
  // has a producer, so it waits, and a page where one canvas waits forever
  // looks exactly like a seam that only half works. This says which.
  const EMBED_DEADLINE_MS = 20_000;
  // Per canvas, because half-failure is this page's whole subject: one window
  // embedded and one still waiting is the interesting outcome and a single
  // flag would hide it.
  const settled = new Set();
  setTimeout(() => {
    for (const [id, appId] of ids) {
      if (!settled.has(id)) {
        console.log(
          'domicile: nothing embedded "' +
            appId +
            '" in #' +
            id +
            " within " +
            EMBED_DEADLINE_MS +
            "ms. The browser holds " +
            "an embed until that app has a producer, so either no " +
            "producer connected or it registered a different app id.",
        );
      }
    }
  }, EMBED_DEADLINE_MS);

  for (const [id, appId] of ids) {
    const canvas = document.getElementById(id);
    if (!canvas.embedExternalSurface) {
      for (const [waiting] of ids) {
        settled.add(waiting);
      }
      console.log(
        "domicile: embedExternalSurface is not exposed; the runtime " +
          "flag is off",
      );
      break;
    }
    // Each resolves independently and neither waits on the other: a producer
    // may be brokered a sink long after the page loaded, and the second window
    // of a desktop always is.
    canvas.embedExternalSurface(appId).then(
      () => {
        settled.add(id);
        console.log("domicile: embedded " + appId + " in #" + id);
      },
      (error) => {
        settled.add(id);
        console.log("domicile: refused " + appId + ": " + error.message);
      },
    );
  }
})();
