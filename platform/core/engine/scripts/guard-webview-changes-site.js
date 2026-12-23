// The shell for guard-webview-changes-site.sh. It draws one browser window in a
// <webview>, takes the <webview> out once the page is on its second site, and
// draws it again once the page is back.
//
// It logs `GUARD shell-loaded` and `GUARD taken-out`.

export const HostShell = (_root, host) => {
  const src = `${new URLSearchParams(location.search).get("site")}/first`;

  let mine = null;
  let view = null;
  let takenOut = false;

  const follow = (path) => {
    if (view === null && (!takenOut || path === "/home")) {
      view = document.createElement("webview");
      view.style.cssText = "position:absolute;inset:0;width:100%;height:100%";
      view.setAttribute("window", mine);
      document.body.append(view);
    } else if (view !== null && path === "/second") {
      view.remove();
      view = null;
      takenOut = true;
      console.log("GUARD taken-out");
    }
  };

  let opened = false;
  host.addEventListener("browserwindowschanged", () => {
    const windows = host.browserWindows ?? [];
    if (!opened) {
      opened = true;
      host.openBrowserWindow(src);
    }
    mine ??= windows[0]?.id ?? null;
    const window = windows.find(({ id }) => id === mine);
    if (window !== undefined) {
      follow(URL.canParse(window.url) ? new URL(window.url).pathname : "");
    }
  });

  console.log("GUARD shell-loaded");
};
