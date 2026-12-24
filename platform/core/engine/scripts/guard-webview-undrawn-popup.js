// The shell for guard-webview-undrawn-popup.sh. It draws one page in a <webview>,
// and the window that page opens only once that window's own page is done.
//
// It logs `GUARD shell-loaded`, `GUARD popup-listed` and `GUARD popup-drawn`,
// and the popup logs `GUARD popup-loaded`.

// The title the popup's page takes once it did what it does undrawn.
const DONE = "done undrawn";

export const HostShell = (_root, desktop) => {
  const src = new URLSearchParams(location.search).get("src");

  const draw = (name, value) => {
    const view = document.createElement("webview");
    view.style.cssText = "position:absolute;inset:0;width:100%;height:100%";
    // `window` goes on before attaching: the element asks for its page then.
    view.setAttribute(name, value);
    document.body.append(view);
  };

  let listed = false;
  let drawn = false;
  desktop.addEventListener("browserwindowschanged", () => {
    const popup = desktop.browserWindows?.[0];
    if (!listed && popup !== undefined) {
      listed = true;
      console.log("GUARD popup-listed");
    }
    if (!drawn && popup?.title === DONE) {
      drawn = true;
      draw("window", popup.id);
      console.log("GUARD popup-drawn");
    }
  });

  draw("src", src);
  console.log("GUARD shell-loaded");
};
