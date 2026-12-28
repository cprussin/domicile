// Shell for guard-webview-page-window.sh: draws each browser window the engine
// lists 320x200, the first at (40, 30) and the next to its right. Makes the
// first 360x220 once its page and frame have read that, which the page says
// with its title. Gives a window the box its page asks for, and says which
// windows have asked. Says the size each window is listed with, and which
// close.
//
// The first window is at `?src=`. It is opened once the engine lists the
// windows, none yet: before that, there is no list to add it to.
//
// Loaded on a domicile:// page, the only origin WebViewGuestHost is bound for.
// Domicile calls `HostShell` once the module loads.

export const HostShell = (root, desktop) => {
  const say = (what) => {
    console.log(`GUARD ${what}`);
  };

  const views = new Map();
  const asked = new Set();
  const sizes = new Map();
  const draw = (id) => {
    const view = document.createElement("webview");
    view.style.position = "absolute";
    view.style.insetInlineStart = `${40 + views.size * 400}px`;
    view.style.insetBlockStart = "30px";
    view.style.inlineSize = "320px";
    view.style.blockSize = "200px";
    view.style.border = "0";
    // Before the view enters the document, which reads it once.
    view.setAttribute("window", id);
    view.addEventListener("domicile-bounds-request", () => {
      const { height, width, x, y } = view.requestedBounds;
      view.style.insetInlineStart = `${x}px`;
      view.style.insetBlockStart = `${y}px`;
      view.style.inlineSize = `${width}px`;
      view.style.blockSize = `${height}px`;
      asked.add(new URL(view.url).pathname);
      say(`asked=${[...asked].join()}`);
    });
    root.append(view);
    return view;
  };

  desktop.addEventListener("browserwindowschanged", () => {
    const windows = desktop.browserWindows ?? [];
    for (const [id, size] of sizes) {
      if (!windows.some((window) => window.id === id)) {
        sizes.delete(id);
        say(`closed size=${size}`);
      }
    }
    for (const { height, id, title, width } of windows) {
      if (!sizes.has(id)) {
        sizes.set(id, `${width}x${height}`);
        say(`listed size=${width}x${height}`);
      }
      if (!views.has(id)) {
        views.set(id, draw(id));
      }
      const view = views.get(id);
      if (title === "read" && view.style.inlineSize === "320px") {
        view.style.inlineSize = "360px";
        view.style.blockSize = "220px";
        say("shell-resized");
      }
    }
  });

  const openPage = () => {
    desktop.openBrowserWindow(new URLSearchParams(location.search).get("src"));
  };
  desktop.addEventListener("browserwindowschanged", openPage, { once: true });

  say("shell-loaded");
};
