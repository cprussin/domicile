// Shell module for guard-shell-web-apis.sh. Paints a box only if the shell's
// own origin has notification permission, can read a cross-origin fetch, as a
// bar widget such as a mail counter would need, and so can its worker, and is
// cross-origin isolated with a SharedArrayBuffer that worker writes to, as
// threaded wasm needs.

/**
 * Whether a worker's write to a SharedArrayBuffer is seen here (it adds one
 * to 41), and whether the worker can read `api`.
 */
const asked = (api) =>
  typeof SharedArrayBuffer === "undefined"
    ? Promise.resolve({ mayShare: false, workerMayRead: false })
    : new Promise((resolve, reject) => {
        const memory = new Int32Array(new SharedArrayBuffer(4));
        memory[0] = 41;
        const worker = new Worker(
          import.meta.resolve("./guard-shell-web-apis-worker.js"),
        );
        worker.addEventListener("message", ({ data: workerMayRead }) => {
          resolve({ mayShare: Atomics.load(memory, 0) === 42, workerMayRead });
        });
        worker.addEventListener("error", (event) => {
          reject(new Error(`the worker failed: ${event.message}`));
        });
        worker.postMessage({ api, memory });
      });

export const HostShell = (root) => {
  /** Reads a required query parameter. */
  const required = (parameters, name) => {
    const value = parameters.get(name);
    if (value === null) {
      throw new Error(`guard-shell-web-apis: ?${name}= is required`);
    } else {
      return value;
    }
  };

  const parameters = new URLSearchParams(location.search);
  const box = document.createElement("div");

  // Inset so the witness shows around it. Whole percentages keep the color on
  // integer pixels.
  box.style.position = "absolute";
  box.style.left = "10%";
  box.style.top = "10%";
  box.style.width = "80%";
  box.style.height = "70%";

  document.body.style.background = `#${required(parameters, "witness")}`;
  root.append(box);
  const paint = () => {
    box.style.background = `#${required(parameters, "color")}`;
  };

  // `unasked=1` is the control's first leg: paint without checking, to prove
  // the harness can see the box. `either=1` is its last: paint if the page or
  // the worker can read, which neither may.
  if (parameters.get("unasked") === "1") {
    paint();
  } else {
    const granted = navigator.permissions
      .query({ name: "notifications" })
      .then((status) => status.state === "granted");
    const api = required(parameters, "api");
    const read = fetch(api)
      .then((response) => response.text())
      .then(
        (text) => text === "ok",
        () => false,
      );
    Promise.all([granted, read, asked(api)]).then(
      ([mayNotify, mayRead, { mayShare, workerMayRead }]) => {
        console.log(
          `GUARD notifications=${mayNotify} read=${mayRead} worker-read=${workerMayRead} isolated=${crossOriginIsolated} shared=${mayShare}`,
        );
        const allowed =
          parameters.get("either") === "1"
            ? mayRead || workerMayRead
            : mayNotify &&
              mayRead &&
              workerMayRead &&
              crossOriginIsolated &&
              mayShare;
        if (allowed) {
          paint();
        }
      },
      (failure) => {
        console.log(`GUARD refused ${failure}`);
      },
    );
  }
};
