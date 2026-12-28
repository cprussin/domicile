// Shell for guard-extension-calls.sh: draws every browser window the engine
// lists, and opens DevTools on the first once its page loads.
//
// Loaded on a domicile:// page, the only origin WebViewGuestHost is bound for.
// Domicile calls `HostShell` once the module loads.

export const HostShell = (root, desktop) => {
  // Side by side, so each is on the screen: DevTools draws the pages of its
  // extensions only while it is.
  root.style.display = "flex";
  root.style.flexWrap = "wrap";
  const shown = new Set();
  const inspectOnceLoaded = (view) => {
    const loaded = () => {
      if (!view.loading) {
        view.removeEventListener("domicile-loading-change", loaded);
        view.inspect();
      }
    };
    view.addEventListener("domicile-loading-change", loaded);
  };
  desktop.addEventListener("browserwindowschanged", () => {
    for (const { id } of desktop.browserWindows ?? []) {
      if (!shown.has(id)) {
        const view = document.createElement("webview");
        // An explicit size: `auto` is the intrinsic 300x150.
        view.style.inlineSize = "320px";
        view.style.blockSize = "200px";
        // Before the view enters the document, which reads it once.
        view.setAttribute("window", id);
        if (shown.size === 0) {
          inspectOnceLoaded(view);
        }
        shown.add(id);
        root.append(view);
      }
    }
  });
};
