// The shell for guard-first-question.sh. It draws each browser window in a
// <webview> only 2 s after it is listed, and answers yes to every dialog. The
// window at `/undrawn` it closes then instead. It logs `GUARD shell-loaded`
// once windows can open, and `GUARD drawn` or `GUARD closed` as it draws or
// closes each; the pages log too.

const DRAWN_AFTER_MS = 2000;

export const HostShell = (_root, host) => {
  document.addEventListener("domicile-dialog", (event) => {
    event.preventDefault();
    event.accept();
  });

  // `window` is set before the element enters the document, when it asks for
  // its page.
  const draw = (id) => {
    const view = document.createElement("webview");
    view.style.inlineSize = "50%";
    view.style.blockSize = "50%";
    view.setAttribute("window", id);
    document.body.append(view);
    console.log("GUARD drawn");
  };

  const drawOrClose = (id) => {
    const { url } = host.browserWindows.find((window) => window.id === id);
    if (new URL(url).pathname === "/undrawn") {
      console.log("GUARD closed");
      host.closeBrowserWindow(id);
    } else {
      draw(id);
    }
  };

  const listed = new Set();
  host.addEventListener("browserwindowschanged", () => {
    for (const { id } of host.browserWindows ?? []) {
      if (!listed.has(id)) {
        listed.add(id);
        setTimeout(() => drawOrClose(id), DRAWN_AFTER_MS);
      }
    }
  });

  console.log("GUARD shell-loaded");
};
