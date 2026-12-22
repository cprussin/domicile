// The shell guard-debug-pipe.sh drives. It draws every browser window the desk
// lists in a `<webview window>`, and opens one private window itself, which a
// script on `debug_pipe` must never hear of.

/** Draws `window` at a size, so its page runs. */
const draw = (window) => {
  const view = document.createElement("webview");
  view.style.inlineSize = "320px";
  view.style.blockSize = "200px";
  // Before attaching: the element reads it once.
  view.setAttribute("window", window.id);
  document.body.append(view);
};

export const HostShell = (root, desktop) => {
  const button = document.createElement("button");
  button.textContent = "GUARD shell button";
  root.append(button);
  const drawn = new Set();
  desktop.addEventListener("browserwindowschanged", () => {
    for (const window of desktop.browserWindows ?? []) {
      if (!drawn.has(window.id)) {
        drawn.add(window.id);
        draw(window);
        if (window.isPrivate) {
          console.log("GUARD debug-pipe private window open");
        }
      }
    }
  });
  desktop.openPrivateBrowserWindow(
    "data:text/html,<title>GUARDprivate</title>",
  );
};
