// Fixture for guard-extension-search.sh: once the app's tab and the page's are
// open, searches in the app's, the page's and a new one, and logs:
//
//   GUARD worker-ran               this worker ran
//   GUARD found app and page       tabs.query listed both
//   GUARD app refused <message>    search.query's error for the app's tab
//   GUARD app searched             it had none
//   GUARD page searched            the page's tab went to the search
//   GUARD app kept                 the app's tab was still at the app then
//   GUARD new tab searched         NEW_TAB opened a tab at the search
//   GUARD done
//   GUARD failed <message>         a call failed that should not have
//
// Read from `globalThis` because the repo's linter does not know the
// extension global `chrome`.
// A block, so its names stay its own rather than the page's globals.
{
  const { search, tabs } = globalThis.chrome;

  const say = (what) => {
    console.log(`GUARD ${what}`);
  };

  const addressOf = (tab) => tab.pendingUrl ?? tab.url ?? "";
  const isApp = (tab) => addressOf(tab).startsWith("domicile://app-");
  const isPage = (tab) => addressOf(tab).startsWith("http://127.0.0.1:");
  const searchesFor = (words) => (tab) => addressOf(tab).includes(words);

  /** The first tab `wanted` takes, once there is one. The guard gives up. */
  const tabThat = async (wanted) => {
    const found = (await tabs.query({})).find(wanted);
    if (found === undefined) {
      await new Promise((resolve) => {
        setTimeout(resolve, 250);
      });
      return tabThat(wanted);
    } else {
      return found;
    }
  };

  const run = async () => {
    say("worker-ran");
    const app = await tabThat(isApp);
    const page = await tabThat(isPage);
    say("found app and page");

    await search.query({ tabId: app.id, text: "guardinapp" }).then(
      () => {
        say("app searched");
      },
      (error) => {
        say(`app refused ${error.message}`);
      },
    );

    await search.query({ tabId: page.id, text: "guardinpage" });
    const searched = await tabThat(searchesFor("guardinpage"));
    if (searched.id === page.id) {
      say("page searched");
    }
    if (isApp(await tabs.get(app.id))) {
      say("app kept");
    }

    await search.query({ disposition: "NEW_TAB", text: "guardinnew" });
    const opened = await tabThat(searchesFor("guardinnew"));
    if (opened.id !== page.id && opened.id !== app.id) {
      say("new tab searched");
    }
    say("done");
  };

  run().catch((error) => {
    say(`failed ${error.message}`);
  });
}
