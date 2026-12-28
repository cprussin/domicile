// Fixture for guard-extension-no-window.sh. Closes the one browser window open,
// then opens a page each way an extension can, closing it before the next, so
// every call is made with no browser window open.
//
// Prints `GUARD <name> opened <address>` for each call, or `refused <why>`.
//
// Read from `globalThis` because the repo's linter does not know the
// extension global `chrome`.
// A block, so its names stay its own rather than the page's globals.
{
  const { runtime, tabs, windows } = globalThis.chrome;

  const say = (what) => {
    console.log(`GUARD ${what}`);
  };

  const closeAll = async () => {
    const open = await tabs.query({});
    await tabs.remove(open.map(({ id }) => id));
    const left = await tabs.query({});
    if (left.length > 0) {
      throw new Error(`${left.length} windows are still open`);
    }
  };

  const open = async (name, call) => {
    await closeAll();
    try {
      await call();
      const [tab] = await tabs.query({});
      say(`${name} opened ${tab?.pendingUrl || tab?.url}`);
    } catch (error) {
      say(`${name} refused ${error.message}`);
    }
  };

  const url = runtime.getURL("options.html");
  const start = async () => {
    await open("tab", () => tabs.create({ url }));
    await open("popup", () => windows.create({ type: "popup", url }));
    await open("options", () => runtime.openOptionsPage());
    say("done");
  };

  let started = false;
  tabs.onUpdated.addListener((_id, { status }) => {
    if (!started && status === "complete") {
      started = true;
      start().catch((error) => {
        say(`failed ${error.message}`);
      });
    }
  });
  say("listening");
}
