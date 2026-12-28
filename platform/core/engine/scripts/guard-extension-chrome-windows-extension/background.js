// Fixture for guard-extension-chrome-windows.sh: once the guard's page is open,
// opens two more pages of its site with no window named.
//
// - `/opened`: a link in an offscreen document that opens a new window.
// - `/uninstalled`: the page chrome.runtime.setUninstallURL() names, by
//   uninstalling itself.
//
// Logs `GUARD <what it did>`, or `GUARD failed <why>`.
//
// Read from `globalThis` because the repo's linter does not know the
// extension global `chrome`.
// A block, so its names stay its own rather than the page's globals.
{
  const { management, offscreen, runtime, tabs } = globalThis.chrome;

  const pause = (ms) =>
    new Promise((resolve) => {
      setTimeout(resolve, ms);
    });

  const run = async (site) => {
    await offscreen.createDocument({
      justification: "The guard opens a window from a page that has none.",
      reasons: ["DOM_PARSER"],
      url: `offscreen.html?open=${encodeURIComponent(`${site}/opened`)}`,
    });
    console.log("GUARD asked-for opened");
    // The offscreen document goes with the extension.
    await pause(2000);
    await runtime.setUninstallURL(`${site}/uninstalled`);
    console.log("GUARD asked-for uninstalled");
    await management.uninstallSelf();
  };

  let started = false;
  const startAt = (tab) => {
    if (!started && URL.canParse(tab.url)) {
      const { origin, pathname } = new URL(tab.url);
      if (pathname === "/start") {
        started = true;
        run(origin).catch((error) => {
          console.log(`GUARD failed ${error.message}`);
        });
      }
    }
  };
  // Either may come first: the page, or this worker.
  tabs.onUpdated.addListener((_id, _change, tab) => startAt(tab));
  void tabs.query({}).then((open) => open.forEach(startAt));
}
