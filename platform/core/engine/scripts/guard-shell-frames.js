// The shell guard-shell-frames.sh runs. It frames what would otherwise have its
// own origin, and tries to reach into each.
//
// Logs to the console, which the engine writes to its log:
//
//   GUARD shell-started   once: the shell's page in a frame runs no shell
//   GUARD empty …         a frame with no address
//   GUARD srcdoc …        one written in the page
//   GUARD blob …          one the shell made
//   GUARD file …          an SVG of the shell's own
//   GUARD emptied …       the same frame, sent to about:blank
//   GUARD page …          the shell's own page
//   GUARD done            nothing is left to try
//
// Each is "apart" or "reached", then how many frames it holds: the ones written
// here hold one, so a count of 0 means the frame shows something else, such as
// an error.

const HOLDS_ONE = "<iframe></iframe>";

export const HostShell = (root) => {
  console.log("GUARD shell-started");
  const blob = URL.createObjectURL(
    new Blob([HOLDS_ONE], { type: "text/html" }),
  );
  const kinds = [
    ["empty", {}],
    ["srcdoc", { srcdoc: HOLDS_ONE }],
    ["blob", { src: blob }],
    ["file", { src: "guard-shell-frames.svg" }],
    ["emptied", { src: "guard-shell-frames.svg" }, "about:blank"],
    ["page", { src: "/" }],
  ];
  kinds
    .reduce(
      (before, [kind, shows, next]) =>
        before
          .then(() => framing(root, shows, next))
          .then((found) => {
            console.log(`GUARD ${kind} ${found}`);
          }),
      Promise.resolve(),
    )
    .then(() => {
      console.log("GUARD done");
    })
    .catch((error) => {
      console.error("guard-shell-frames: the shell could not report", error);
    });
};

/**
 * Whether the shell reaches into a frame showing `shows`, and what it holds.
 * With `next`, asked once the frame has gone there.
 */
const framing = (root, shows, next) =>
  new Promise((resolve) => {
    const frame = document.createElement("iframe");
    const answer = () => {
      const reached = frame.contentDocument === null ? "apart" : "reached";
      resolve(`${reached} ${frame.contentWindow.length}`);
      frame.remove();
    };
    frame.addEventListener(
      "load",
      () => {
        if (next === undefined) {
          answer();
        } else {
          frame.addEventListener("load", answer, { once: true });
          frame.src = next;
        }
      },
      { once: true },
    );
    Object.assign(frame, shows);
    root.append(frame);
  });
