// Shell module for guard-webview-meta-press.sh: one browser window under a
// strip of shell UI, dragged in with and without Meta.
//
// A shell moves and resizes windows on Meta+drag, and draws the grab that
// catches it only once it hears Meta. A press made with Meta can arrive first,
// so patch 0311 sends it, its drag and its release to this document instead of
// the page in the window. This module says which document each event reached.
//
// Console lines (the engine writes them to its log):
//
//   GUARD shell-pointerdown target=… meta=…  a press reached this document
//   GUARD shell-drag target=…                 a move with a button held did
//   GUARD shell-pointerup target=…            a release did
//
// `GUARD guest-mousedown` comes from the page in the window; see
// guard-webview-guest-page.py.
//
// The document Domicile writes calls `HostShell` once the module loads.

export const HostShell = () => {
  const say = (what) => {
    console.log(`GUARD ${what}`);
  };

  // No defaults, so a misconfigured guard fails instead of measuring
  // something else.
  const required = (name) => {
    const value = new URLSearchParams(location.search).get(name);
    if (value === null) {
      throw new Error(`guard-webview-meta-press: ?${name}= is required`);
    } else {
      return value;
    }
  };
  const stripHeight = required("strip");
  const source = required("src");

  const strip = document.createElement("div");
  strip.style.position = "absolute";
  strip.style.insetBlockStart = "0";
  strip.style.insetInline = "0";
  strip.style.blockSize = `${stripHeight}px`;
  strip.style.background = "#204060";

  // Sized explicitly: a <webview> is a replaced element. See
  // guard-webview-click.js.
  const view = document.createElement("webview");
  view.style.position = "absolute";
  view.style.insetBlockStart = `${stripHeight}px`;
  view.style.insetInline = "0";
  view.style.inlineSize = "100%";
  view.style.blockSize = `calc(100% - ${stripHeight}px)`;
  view.style.border = "0";

  document.addEventListener("pointerdown", (event) => {
    say(
      `shell-pointerdown target=${event.target.localName} meta=${event.metaKey}`,
    );
  });
  document.addEventListener("pointermove", (event) => {
    if (event.buttons !== 0) {
      say(`shell-drag target=${event.target.localName}`);
    }
  });
  document.addEventListener("pointerup", (event) => {
    say(`shell-pointerup target=${event.target.localName}`);
  });

  document.body.style.margin = "0";
  document.body.append(strip);
  // `src` last: it requests a guest, which needs the element in the document.
  document.body.append(view);
  view.setAttribute("src", source);
  say("shell-loaded");
};
