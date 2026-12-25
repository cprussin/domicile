// The preload guard-electron-webview.sh gives each window whose page has a
// <webview>: as platform/app-runtimes/electron's webview-preload.cjs, it has
// the engine define the element in the page's own world, but it shows the
// page only as the app says so.
// biome-ignore-all lint/style/noCommonJs: a preload is CommonJS, as Electron runs it.
{
  const { ipcRenderer, webFrame } = require("electron");

  const define = (hooks, show) => {
    customElements.define(
      "webview",
      class extends HTMLElement {
        connectedCallback() {
          const frame = document.createElement("iframe");
          frame.style.cssText = "border: 0; height: 100%; width: 100%";
          this.attachShadow({ mode: "open" }).append(frame);
          hooks.listen(() => {
            show(frame, Number(this.dataset.window));
          });
          hooks.say(this instanceof HTMLElement);
        }
      },
    );
  };

  webFrame.defineWebview(define, {
    listen: (hear) => {
      ipcRenderer.on("show", () => {
        hear();
      });
    },
    say: (isElement) => {
      ipcRenderer.send("defined", isElement);
    },
  });
}
