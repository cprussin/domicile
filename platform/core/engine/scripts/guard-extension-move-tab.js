// The shell module guard-extension-move-tab.sh loads: draws the first browser
// window the desk lists, and says which extension window it is in as that
// changes.
//
// Console lines, which the engine writes to its log:
//
//   GUARD shell-loaded           this module ran
//   GUARD installed              the fixture's row arrived, badged: it is
//                                installed and its listeners are registered
//   GUARD listed extension=…     the window's `extensionWindow`, or `null` in
//                                the desk's own window, first and on each change
//
// The engine's document calls `HostShell` once the module loads.

export const HostShell = (root, desktop) => {
  const say = (what) => {
    console.log(`GUARD ${what}`);
  };

  let view;
  let listed;

  desktop.addEventListener("browserwindowschanged", () => {
    const windows = desktop.browserWindows ?? [];
    if (view === undefined && windows.length > 0) {
      // An explicit size: a replaced element with `auto` size takes its
      // intrinsic 300x150. `window` is set before attaching, since the element
      // reads it once, on asking for a guest.
      view = document.createElement("webview");
      view.style.position = "absolute";
      view.style.inset = "0";
      view.style.inlineSize = "100%";
      view.style.blockSize = "100%";
      view.style.border = "0";
      view.setAttribute("window", windows[0].id);
      root.append(view);
    }
    const drawn = windows.find(
      (window) => window.id === view?.getAttribute("window"),
    );
    if (drawn !== undefined && drawn.extensionWindow !== listed) {
      listed = drawn.extensionWindow;
      say(`listed extension=${listed}`);
    }
  });

  // The fixture's name, from its manifest.
  const FIXTURE = "Domicile move-tab guard";
  let installed = false;
  desktop.addEventListener("extensionschanged", () => {
    const badged = (desktop.extensions ?? []).some(
      (extension) => extension.name === FIXTURE && extension.badgeText === "on",
    );
    if (!installed && badged) {
      installed = true;
      say("installed");
    }
  });

  say("shell-loaded");
};
