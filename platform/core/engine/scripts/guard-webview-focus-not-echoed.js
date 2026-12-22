// Shell module for guard-webview-focus-not-echoed.sh: two browser windows side
// by side, focused one right after the other.
//
// Focusing a <webview> asks the browser to focus its guest. The browser must
// not tell this renderer back: told late, the shell's document focuses the
// first element again, after the shell has moved focus on to the second.
//
// Each round blurs, focuses one view then the other in the same task, and
// watches for a second.
//
// Console lines (the engine writes them to its log):
//
//   GUARD shell-loaded            the module ran
//   GUARD views-ready             both guests loaded; rounds start
//   GUARD stray target=… after=…  the view focused first took focus again.
//                                 The claim is that this never appears
//   GUARD round n kept=…          whether the view focused last kept it
//   GUARD done                    every round ran
//
// ?echo=fake is the control: the module itself focuses the first view again
// 50 ms into the round, which must be reported.

export const HostShell = () => {
  /** Reads a required query parameter. */
  const required = (parameters, name) => {
    const value = parameters.get(name);
    if (value === null) {
      throw new Error(`guard-webview-focus-not-echoed: ?${name}= is required`);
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
  const fake = parameters.get("echo") === "fake";
  const WATCH_MS = 1000;

  const view = (side) => {
    const element = document.createElement("webview");
    element.style.position = "absolute";
    element.style.insetBlock = "0";
    element.style.insetInlineStart = side === 0 ? "0" : "50%";
    // A replaced element: sized explicitly, or it takes 300x150.
    element.style.inlineSize = "50%";
    element.style.blockSize = "100%";
    element.style.border = "0";
    return element;
  };
  const views = [view(0), view(1)];

  const sleep = (ms) =>
    new Promise((resolve) => {
      setTimeout(resolve, ms);
    });

  const loaded = (element) =>
    new Promise((resolve) => {
      const check = () => {
        if (element.url !== "" && !element.loading) {
          element.removeEventListener("domicile-loading-change", check);
          resolve();
        }
      };
      element.addEventListener("domicile-loading-change", check);
      check();
    });

  const run = async () => {
    await Promise.all(views.map(loaded));
    // The first frames, so both guests can take focus.
    await sleep(1000);
    say("views-ready");
    for (let round = 1; round <= rounds; round++) {
      const [first, last] = round % 2 === 0 ? views : [...views].reverse();
      document.activeElement?.blur();
      await sleep(500);
      const start = performance.now();
      const stray = (event) => {
        if (event.target === first) {
          say(
            `stray target=${views.indexOf(first)} after=${Math.round(performance.now() - start)}ms`,
          );
        }
      };
      first.focus();
      last.focus();
      document.addEventListener("focusin", stray);
      if (fake) {
        setTimeout(() => {
          first.focus();
        }, 50);
      }
      await sleep(WATCH_MS);
      document.removeEventListener("focusin", stray);
      say(`round ${round} kept=${document.activeElement === last}`);
    }
    say("done");
  };

  document.body.style.margin = "0";
  // `src` last: it requests a guest, which needs the element in the document.
  document.body.append(...views);
  for (const element of views) {
    element.setAttribute("src", source);
  }
  say("shell-loaded");
  run().catch((error) => {
    say(`failed ${error}`);
  });
};
