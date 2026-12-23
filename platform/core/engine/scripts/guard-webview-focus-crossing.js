// Shell module for guard-webview-focus-crossing.sh: a field in the shell beside
// a browser window, and a shell that is busy when a press lands on it.
//
// The press makes the browser focus the shell. The shell, busy, handles the
// press first, takes the focus and gives it back to the page, so the browser's
// message arrives after the shell's own. The field must still be able to take the
// keyboard after that.
//
// Console lines (the engine writes them to its log):
//
//   GUARD shell-loaded          the module ran
//   GUARD busy n                the shell stops answering for BUSY_MS: press now
//   GUARD round n crossed=… took=…
//                               `crossed`: the press landed while the shell was
//                               busy. `took`: the field took the keyboard after
//   GUARD done                  every round ran
//
// ?asks=no is the control: the shell never asks for the field's focus, so no
// round may report that it took the keyboard.

export const HostShell = () => {
  /** Reads a required query parameter. */
  const required = (parameters, name) => {
    const value = parameters.get(name);
    if (value === null) {
      throw new Error(`guard-webview-focus-crossing: ?${name}= is required`);
    } else {
      return value;
    }
  };

  const say = (what) => {
    console.log(`GUARD ${what}`);
  };

  const parameters = new URLSearchParams(location.search);
  const source = required(parameters, "src");
  const rounds = Number(required(parameters, "rounds"));
  const asks = required(parameters, "asks") === "yes";
  // Long enough for the script to start, connect and press.
  const BUSY_MS = 2000;
  const PRESS_MS = 10_000;

  const field = document.createElement("input");
  field.style.position = "absolute";
  field.style.insetBlockStart = "0";
  field.style.insetInlineStart = "0";

  const view = document.createElement("webview");
  view.style.position = "absolute";
  view.style.insetBlock = "0";
  view.style.insetInlineStart = "50%";
  // A replaced element: sized explicitly, or it takes 300x150.
  view.style.inlineSize = "50%";
  view.style.blockSize = "100%";
  view.style.border = "0";

  const sleep = (ms) =>
    new Promise((resolve) => {
      setTimeout(resolve, ms);
    });

  const loaded = () =>
    new Promise((resolve) => {
      const check = () => {
        if (view.url !== "" && !view.loading) {
          view.removeEventListener("domicile-loading-change", check);
          resolve();
        }
      };
      view.addEventListener("domicile-loading-change", check);
      check();
    });

  /** When the press was made, once the shell has given the page the focus. */
  const press = () =>
    new Promise((resolve) => {
      const timeout = setTimeout(() => {
        resolve(Number.POSITIVE_INFINITY);
      }, PRESS_MS);
      addEventListener(
        "mousedown",
        (event) => {
          // Or the press focuses the shell's body, after the page.
          event.preventDefault();
          // Focusing the page alone would do nothing: the shell has not heard
          // yet that the page lost the focus.
          field.focus();
          view.focus();
          clearTimeout(timeout);
          resolve(event.timeStamp);
        },
        { once: true },
      );
    });

  const run = async () => {
    await loaded();
    // The first frames, so the page can take focus and a press can be aimed.
    await sleep(1000);
    for (let round = 1; round <= rounds; round++) {
      field.blur();
      view.focus();
      await sleep(500);
      const pressed = press();
      say(`busy ${round}`);
      const until = performance.now() + BUSY_MS;
      while (performance.now() < until) {
        // Busy, as a shell drawing a heavy frame is.
      }
      const crossed = (await pressed) < until;
      await sleep(500);
      if (asks) {
        field.focus();
      }
      await sleep(500);
      const took = document.activeElement === field && document.hasFocus();
      say(`round ${round} crossed=${crossed} took=${took}`);
    }
    say("done");
  };

  document.body.style.margin = "0";
  document.body.style.blockSize = "100vh";
  // `src` last: it requests a guest, which needs the element in the document.
  document.body.append(field, view);
  view.setAttribute("src", source);
  say("shell-loaded");
  run().catch((error) => {
    say(`failed ${error}`);
  });
};
