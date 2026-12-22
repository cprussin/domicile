// Fixture for guard-extension-electron-window.sh. Says each page it can see, by
// the page's `as`: `app` for the Electron app's window, `browser` for the
// shell's <webview>. The browser's loads after the app's, so what the worker
// lists then would name both.
//
// Read from `globalThis` because the repo's linter does not know the
// extension global `chrome`.
// A block, so its names stay its own rather than the page's globals.
{
  const { debugger: devtools, runtime, tabs, webRequest } = globalThis.chrome;

  const say = (what) => {
    console.log(`GUARD ${what}`);
  };

  /** Which page an address is, or null for one that is not the guard's. */
  const pageAt = (url) =>
    url.startsWith("http") ? new URL(url).searchParams.get("as") : null;

  const sayEach = (how, urls) => {
    for (const as of new Set(urls.map(pageAt))) {
      if (as !== null) {
        say(`${how} as=${as}`);
      }
    }
  };

  webRequest.onBeforeRequest.addListener(
    ({ url }) => {
      sayEach("request", [url]);
    },
    { urls: ["http://127.0.0.1/*"] },
  );

  tabs.onUpdated.addListener((_id, _change, tab) => {
    sayEach("tab", [tab.url]);
    // Its title comes last, and says whether the content script ran.
    if (pageAt(tab.url) === "browser" && tab.title.startsWith("done|")) {
      Promise.all([tabs.query({}), devtools.getTargets()]).then(
        ([listed, targets]) => {
          sayEach(
            "tab",
            listed.map(({ url }) => url),
          );
          sayEach(
            "script",
            listed
              .filter(({ title }) => title === "done|script")
              .map(({ url }) => url),
          );
          sayEach(
            "target",
            targets.map(({ url }) => url),
          );
          say("done");
        },
        (error) => {
          say(`refused ${error.message}`);
        },
      );
    }
  });
  say(`listening ${runtime.id}`);
}
