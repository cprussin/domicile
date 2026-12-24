// The shell for guard-webview-crash-redrawn.sh. It draws one browser window in
// a <webview>, crashes its page, draws it in another <webview>, and reloads it
// there.
//
// It logs `GUARD shell-loaded`, `GUARD crashed`, `GUARD redrawn gone=R` with
// the second <webview>'s `renderProcessGone` (`none` for ""), and the page logs
// its own loads.

// How long a page that starts by itself has to say so.
const SETTLE_MS = 3000;

export const HostShell = (_root, host) => {
  const parameters = new URLSearchParams(location.search);
  const src = parameters.get("src");

  let mine = null;

  const draw = () => {
    const view = document.createElement("webview");
    view.style.cssText = "position:absolute;inset:0;width:100%;height:100%";
    view.setAttribute("window", mine);
    document.body.append(view);
    return view;
  };

  const drawAgain = () => {
    const view = draw();
    setTimeout(() => {
      console.log(`GUARD redrawn gone=${view.renderProcessGone || "none"}`);
      view.reload();
    }, SETTLE_MS);
  };

  const drawAndCrash = () => {
    const view = draw();
    view.addEventListener("domicile-loading-change", () => {
      if (!view.loading && view.url === src) {
        view.src = "chrome://crash";
      }
    });
    view.addEventListener(
      "domicile-render-process-change",
      () => {
        console.log("GUARD crashed");
        view.remove();
        drawAgain();
      },
      { once: true },
    );
  };

  let opened = false;
  host.addEventListener("browserwindowschanged", () => {
    if (!opened) {
      opened = true;
      host.openBrowserWindow(src);
    }
    const window = host.browserWindows?.[0];
    if (mine === null && window !== undefined) {
      mine = window.id;
      drawAndCrash();
    }
  });

  console.log("GUARD shell-loaded");
};
