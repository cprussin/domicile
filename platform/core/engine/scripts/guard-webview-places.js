// The shell guard-webview-places.sh drives. The left half is a browser window's
// page in a <webview>. The right half is an <app> showing the same page at
// another place.
//
// The guard calls `guardOpen()`, `guardScroll(y)` and `guardSwap()` over the
// debugging port, each for the one place.

const HALF = "position:absolute;top:0;width:50%;height:100%;border:0;";

export const HostShell = (_root, host) => {
  const src = new URLSearchParams(location.search).get("src");
  if (src === null) {
    throw new Error("guard-webview-places: ?src= is required");
  }

  const view = document.createElement("webview");
  view.style.cssText = `${HALF}left:0`;
  let place = null;
  globalThis.guardOpen = () => {
    place = view.openPlace();
    const app = document.createElement("app");
    app.style.cssText = `${HALF}left:50%`;
    app.setAttribute("app-id", place);
    document.body.append(app);
  };
  globalThis.guardScroll = (y) => {
    view.scrollPlace(place, 0, y);
  };
  globalThis.guardSwap = () => {
    view.swapPlace(place);
  };

  // The first list is empty, so this opens the window; the next one holds it.
  let opened = false;
  host.addEventListener("browserwindowschanged", () => {
    const [window] = host.browserWindows ?? [];
    if (!opened) {
      opened = true;
      host.openBrowserWindow(src);
    }
    if (window !== undefined && !view.isConnected) {
      view.setAttribute("window", window.id);
      document.body.append(view);
    }
  });

  console.log("GUARD shell-loaded");
};
