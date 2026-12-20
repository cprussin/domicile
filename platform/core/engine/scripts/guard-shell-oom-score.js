// The shell for guard-shell-oom-score.sh: one <webview> showing a page, so the
// engine runs a page's renderer beside the shell's.
//
// Console lines (the engine writes them to its log):
//
//   GUARD shell-loaded     this module ran
//   GUARD page-loaded      the <webview>'s page ran, in its own renderer
//
// Everything is inside `HostShell`, which Domicile's document calls once the module
// loads.

export const HostShell = (_root, desktop) => {
  if (desktop === null || desktop === undefined) {
    throw new Error(
      "guard-shell-oom-score: no desktop was handed to Shell, so this" +
        " document was not served by the forked engine",
    );
  }
  console.log("GUARD shell-loaded");

  const view = document.createElement("webview");
  view.style.position = "absolute";
  view.style.inset = "0";
  view.style.inlineSize = "100%";
  view.style.blockSize = "100%";
  view.style.border = "0";
  // Set `src` last: it requests a guest, which needs the element in the
  // document.
  document.body.append(view);
  view.setAttribute(
    "src",
    `data:text/html,${encodeURIComponent(
      '<p>page</p><script>console.log("GUARD page-loaded")</script>',
    )}`,
  );
};
