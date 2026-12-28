// The shell module guard-webview-reload-cache.sh loads: one browser window at
// ?src=, reloaded once with reload() and once with reloadIgnoringCache(), each
// as the load before it finishes.
//
// Logs `GUARD shell-loaded`, `GUARD reloading`,
// `GUARD reloading-ignoring-cache` and, once the third load is done,
// `GUARD done`.

export const HostShell = () => {
  const say = (what) => {
    console.log(`GUARD ${what}`);
  };

  const src = new URLSearchParams(location.search).get("src");
  if (src === null) {
    throw new Error("guard-webview-reload-cache: ?src= is required");
  }

  const view = document.createElement("webview");
  view.style.position = "absolute";
  view.style.inset = "0";
  view.style.inlineSize = "100%";
  view.style.blockSize = "100%";
  view.style.border = "0";

  // What follows each load, in order.
  const next = [
    () => {
      say("reloading");
      view.reload();
    },
    () => {
      say("reloading-ignoring-cache");
      view.reloadIgnoringCache();
    },
    () => {
      say("done");
    },
  ];
  view.addEventListener("domicile-loading-change", () => {
    if (!view.loading && view.url === src) {
      next.shift()?.();
    }
  });

  // `src` after insertion: it asks for a guest, which needs a frame.
  document.body.append(view);
  view.setAttribute("src", src);

  say("shell-loaded");
};
