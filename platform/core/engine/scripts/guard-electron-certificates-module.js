// The shell for guard-electron-certificates.sh. It draws every browser window
// on the desk, and presses "Continue anyway" on every page that fails, as a
// user would where the shell offers it.
//
//   GUARD shell-loaded             this module ran
//   GUARD drawn id=…               a browser window was drawn
//   GUARD pressed url=… offered=…  a page failed and was asked for anyway,
//                                  whether or not the engine offered it

export const HostShell = (_root, desktop) => {
  const say = (what) => {
    console.log(`GUARD ${what}`);
  };

  const draw = (id) => {
    const view = document.createElement("webview");
    view.style.position = "absolute";
    view.style.inset = "0";
    view.style.inlineSize = "100%";
    view.style.blockSize = "100%";
    view.setAttribute("window", id);
    view.addEventListener("domicile-page-failure-change", () => {
      if (view.pageFailure !== "") {
        const offered = view.pageFailureCanProceed;
        view.proceedPastWarning();
        say(`pressed url=${view.pageFailureUrl} offered=${offered}`);
      }
    });
    document.body.append(view);
  };

  const drawn = new Set();
  desktop.addEventListener("browserwindowschanged", () => {
    for (const window of desktop.browserWindows ?? []) {
      if (!drawn.has(window.id)) {
        drawn.add(window.id);
        draw(window.id);
        say(`drawn id=${window.id}`);
      }
    }
  });

  say("shell-loaded");
};
