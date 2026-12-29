// The shell module guard-extension-chrome-windows.sh loads.
//
// Opens `?site=`'s /start, and draws every browser window the desk lists.
//
// It must be a domicile:// document: the browser binds WebViewGuestHost only
// for the shell's origin.
//
// Console output, which the engine writes to its log:
//
//   GUARD window url=…   a listed browser window, when first listed with an
//                        address
//
// The engine's document calls `HostShell` once the module loads.

export const HostShell = (_root, desktop) => {
  const drawn = new Set();
  const logged = new Set();
  desktop.addEventListener("browserwindowschanged", () => {
    for (const window of desktop.browserWindows ?? []) {
      if (!drawn.has(window.id)) {
        drawn.add(window.id);
        const view = document.createElement("webview");
        view.style.inlineSize = "320px";
        view.style.blockSize = "200px";
        view.setAttribute("window", window.id);
        document.body.append(view);
      }
      if (!logged.has(window.id) && window.url !== "") {
        logged.add(window.id);
        console.log(`GUARD window url=${window.url}`);
      }
    }
  });

  const site = new URLSearchParams(location.search).get("site");
  desktop.openBrowserWindow(`${site}/start`);
};
