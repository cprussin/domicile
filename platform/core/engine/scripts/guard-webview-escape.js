// Shell for guard-webview-escape.sh: one browser window, with the keyboard
// left in the shell's document.
//
// And for guard-extension-popup-escape.sh, with `?keyboard=page`: the page
// takes the keyboard once it loads. `?popup=1` makes it an extension's popup.
// It logs `GUARD guest-key KEY` for each key the engine passes on from the
// page.
//
// A module, because the engine writes the shell document and loads one module
// (see ShellURLLoaderFactory::ShellDocument). Loaded on a domicile:// page, the
// only origin WebViewGuestHost is bound for.
//
// Otherwise do not focus the window. The crash is on the embedder's (shell's)
// WebContents, through the `BrowserPluginEmbedder` an attach creates there. A
// focused guest handles keys in its own WebContents and cannot reach it.
// `guard-webview-keyboard.js` does the opposite on purpose.
//
// Logs `GUARD document-keydown code=…` for diagnostics only: a headless window
// may get no key events in the page. The guard reads `guest-loaded` from
// guard-webview-guest-page.py to know the shell is an embedder.
//
// Domicile calls `HostShell` once the module loads.

export const HostShell = () => {
  /**
   * Reads a required query parameter. No default, so a misconfigured run fails.
   */
  const required = (parameters, name) => {
    const value = parameters.get(name);
    if (value === null) {
      throw new Error(`guard-webview-escape: ?${name}= is required`);
    } else {
      return value;
    }
  };

  const say = (what) => {
    console.log(`GUARD ${what}`);
  };

  const parameters = new URLSearchParams(location.search);
  const view = document.createElement("webview");

  view.style.position = "absolute";
  view.style.inset = "0";
  view.style.inlineSize = "100%";
  view.style.blockSize = "100%";
  view.style.border = "0";

  document.addEventListener("keydown", (event) => {
    say(`document-keydown code=${event.code}`);
  });

  view.addEventListener("domicile-guest-keydown", ({ key }) => {
    say(`guest-key ${key}`);
  });
  if (parameters.get("popup") === "1") {
    // Before attaching: the engine reads it once.
    view.setAttribute("extensionpopup", "");
  }
  if (parameters.get("keyboard") === "page") {
    view.addEventListener("domicile-loading-change", () => {
      if (!view.loading) {
        view.focus();
        say("focused");
      }
    });
  }

  // Set `src` after attaching: it requests the guest, which needs a frame.
  document.body.append(view);
  view.setAttribute("src", required(parameters, "src"));
};
