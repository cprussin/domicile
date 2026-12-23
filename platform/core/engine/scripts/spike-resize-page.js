// The script of spike-resize-page.html, a file of its own: a shell's page runs only scripts
// from the shell root, not inline ones.
(() => {
  // Must match what guard-css-and-resize.sh passes as --resize-from and --resize-to.
  // The producer is told these sizes so that "the box changed and the producer
  // was reconfigured to match" is checked against what the page actually did,
  // rather than against whatever it happened to be told.
  const FROM = { height: 90, width: 120 };
  const TO = { height: 130, width: 180 };

  // How long to hold the first size before growing. Long enough for the
  // producer to have submitted at it; the producer waits for the second
  // configure rather than for a clock, so this is a floor and not a deadline.
  const HOLD_MS = 1500;

  const DEFAULT_COLOR = "00C853";

  /** See spike-css-page.html: the harness is what makes the two agree. */
  const parseColor = (raw) => {
    if (/^[0-9a-fA-F]{6}$/.test(raw)) {
      return "#" + raw;
    } else {
      throw new Error('?color= wants RRGGBB hex, got "' + raw + '"');
    }
  };

  const COLOR = parseColor(
    new URLSearchParams(location.search).get("color") ?? DEFAULT_COLOR,
  );

  const app = document.getElementById("app");
  const control = document.getElementById("control");
  control.style.background = COLOR;

  /** Sizes both boxes, so the two halves stay comparable across the resize. */
  const setSize = (size) => {
    for (const element of [app, control]) {
      element.style.width = size.width + "px";
      element.style.height = size.height + "px";
    }
  };

  // The window this page resizes. The markup names the default so that opening
  // the page by hand shows something; this reflects ?app= onto the element for
  // the scripts, because two producers drive this page —
  // `domicile_css_parity` from guard-css-and-resize.sh and
  // `domicile_engine_smoke` from spike-engine.sh — and they register different
  // app ids. `app-id` is a reflected content attribute, so setting it here and
  // writing it above are one operation, and setting it to what it already is
  // costs a re-embed that returns at its own in-flight guard.
  //
  // A wrong id still does not fail: the browser holds an embed until that app
  // has a producer, so it waits forever.
  const APP_ID =
    new URLSearchParams(location.search).get("app") ?? "domicile-spike";
  app.setAttribute("app-id", APP_ID);

  // WHAT THIS PAGE CAN SEE, WHICH IS NOT THE EMBED. Through the canvas the
  // embed was a promise and a rejection named its own reason. The tag has
  // neither: it asks the browser from layout and the browser holds the reply
  // until a producer registers that app id, so embedded, refused and still
  // waiting are one silence from here.
  //
  // The box is what is left, and it is the more useful half anyway. An <app>
  // with no box never asks at all — `Embed()` returns at its empty-size guard,
  // which is how a window that is never asked for became a window that never
  // arrives, for two days, with nothing logged anywhere.
  const EMBED_DEADLINE_MS = 20_000;
  setTimeout(() => {
    const rect = app.getBoundingClientRect();
    console.log(
      'domicile: <app app-id="' +
        APP_ID +
        '"> is laid out at ' +
        Math.round(rect.width) +
        "x" +
        Math.round(rect.height) +
        ". Whether the browser answered is not visible from this " +
        "page; a box of 0x0 is the one failure that is — that " +
        "element never asked.",
    );
  }, EMBED_DEADLINE_MS);

  // The whole of the reconfigure. Growing the box is the entire operation:
  // layout reports the new box, the element re-embeds at it, and the producer
  // is told. Nothing is called, which is the difference between this page and
  // the one it replaced.
  setSize(FROM);
  setTimeout(() => {
    setSize(TO);
  }, HOLD_MS);
})();
