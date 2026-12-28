// The shell for guard-closing-download.sh. It opens one browser window at
// `?page=`, whose page starts a download and closes itself, and draws it.
//
// - The first question where the download goes is held for `?hold=` ms, longer
//   than a closed window's page lives (kLinger), then answered with the path
//   `?pick=`, or canceled with `?negative=1`.
// - Once that window has left the list it opens a second, at `?page=` with
//   `?late=1`: its page closes before the file comes.
//
// It logs to the console, which the engine writes to its log:
//
//   GUARD shell-loaded            this module ran
//   GUARD asked                   the first page's download asked the shell
//   GUARD waited listed=BOOL      whether its window was open once held
//   GUARD answered                the question was answered
//   GUARD closed                  the first window left the list
//   GUARD late-closed             the second did
//
// Everything is inside `HostShell`, which Domicile's document calls once the
// module loads.

export const HostShell = (_root, desktop) => {
  const say = (what) => {
    console.log(`GUARD ${what}`);
  };

  /**
   * Reads a required query parameter. A default would make a misinvoked guard
   * measure the wrong thing.
   */
  const required = (parameters, name) => {
    const value = parameters.get(name);
    if (value === null) {
      throw new Error(`guard-closing-download: ?${name}= is required`);
    } else {
      return value;
    }
  };

  const host = desktop;
  if (host === null || host === undefined) {
    throw new Error(
      "guard-closing-download: no desktop was handed to Shell, so this " +
        "document was not served by the forked engine",
    );
  }

  const parameters = new URLSearchParams(location.search);
  const page = required(parameters, "page");
  const pick = required(parameters, "pick");
  const hold = Number(required(parameters, "hold"));
  const negative = required(parameters, "negative") === "1";

  document.body.style.margin = "0";

  const isListed = (id) =>
    (host.browserWindows ?? []).some((window) => window.id === id);

  // A full-size <webview> for window `id`, as a shell draws one. `window` is
  // set before the element enters the document, when it asks for its page.
  const views = new Map();
  const draw = (id) => {
    const view = document.createElement("webview");
    view.style.position = "absolute";
    view.style.inset = "0";
    view.style.inlineSize = "100%";
    view.style.blockSize = "100%";
    view.style.border = "0";
    view.setAttribute("window", id);
    document.body.append(view);
    views.set(id, view);
  };

  document.addEventListener("domicile-file-chooser", (event) => {
    event.preventDefault();
    const id = event.target.getAttribute("window");
    say("asked");
    setTimeout(() => {
      say(`waited listed=${isListed(id)}`);
      if (negative) {
        event.cancel();
      } else {
        event.choose([pick]);
      }
      say("answered");
    }, hold);
  });

  // The addresses still to open, in turn.
  const pages = [
    { address: page, closed: "closed" },
    { address: `${page}?late=1`, closed: "late-closed" },
  ];
  let open;

  const onList = (windows) => {
    for (const [id, view] of views) {
      if (!isListed(id)) {
        view.remove();
        views.delete(id);
        say(open.closed);
        open = undefined;
      }
    }
    for (const { id } of windows) {
      if (!views.has(id)) {
        draw(id);
      }
    }
    if (open === undefined && pages.length > 0) {
      open = pages.shift();
      host.openBrowserWindow(open.address);
    }
  };

  host.addEventListener("browserwindowschanged", () => {
    onList(host.browserWindows ?? []);
  });

  say("shell-loaded");
};
