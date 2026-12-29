// Fixture for guard-extension-calls.sh. Once its page loads, makes each call
// the guard's CLAIMS name and prints `GUARD <claim> <answer>`.
//
// Read from `globalThis` because the repo's linter does not know the
// extension global `chrome`.
// A block, so its names stay its own rather than the page's globals.
{
  const { history, runtime, search, sessions, tabs, windows } =
    globalThis.chrome;

  // How long a call may take before it counts as unanswered.
  const PATIENCE_MS = 10_000;

  const say = (what) => {
    console.log(`GUARD ${what}`);
  };

  const patience = () =>
    new Promise((resolve) => {
      setTimeout(() => {
        resolve("no answer");
      }, PATIENCE_MS);
    });

  const claim = async (name, call) => {
    try {
      say(`${name} ${await Promise.race([call(), patience()])}`);
    } catch (error) {
      say(`${name} refused ${error.message}`);
    }
  };

  // Asks `read` again until `wanted` likes its answer, which is then the last.
  const until = async (read, wanted) => {
    let answer = await read();
    for (const end = Date.now() + PATIENCE_MS / 2; Date.now() < end; ) {
      if (wanted(answer)) {
        break;
      }
      await new Promise((resolve) => {
        setTimeout(resolve, 100);
      });
      answer = await read();
    }
    return answer;
  };

  const addressOf = ({ pendingUrl, url }) => pendingUrl || url || "";

  const searches = (tab) => addressOf(tab).includes("q=domicile+guard");

  const sizeOf = ({ width, height }) => `${width}x${height}`;

  // The tab DevTools' page says it inspects. The shell opens DevTools.
  const inspecting = new Promise((resolve) => {
    runtime.onMessage.addListener((message) => {
      resolve(message.inspecting);
    });
  });

  const start = async (page) => {
    await claim("devtools-tab-id", async () => {
      const id = await inspecting;
      return id === String(page.id) ? "the page's" : id;
    });
    await claim("window-size", async () =>
      sizeOf(await windows.get(page.windowId)),
    );
    // The shell draws every window at one size, whatever is asked.
    await claim("popup-size", async () => {
      const { id } = await windows.create({
        height: 300,
        type: "popup",
        url: page.url,
        width: 400,
      });
      const drawn = await until(
        () => windows.get(id),
        ({ width }) => width !== undefined,
      );
      await windows.remove(id);
      return sizeOf(drawn);
    });
    await claim("search", async () => {
      // In front, so it is the one a worker's search is for.
      const { id } = await tabs.create({ url: page.url });
      await search.query({ text: "domicile guard" });
      const tab = await until(() => tabs.get(id), searches);
      await tabs.remove(id);
      return searches(tab) ? "searched" : addressOf(tab);
    });
    await claim("search-new-tab", async () => {
      await search.query({ disposition: "NEW_TAB", text: "domicile guard" });
      const all = await until(
        () => tabs.query({}),
        (open) => open.some(searches),
      );
      return all.some(searches) ? "searched" : "opened no search";
    });
    await claim("restore", async () => {
      const url = page.url.replace("/page", "/page?closed");
      const { id } = await tabs.create({ url });
      await until(
        () => tabs.get(id),
        ({ status }) => status === "complete",
      );
      await tabs.remove(id);
      const { tab } = await sessions.restore();
      return addressOf(tab) === url ? "the closed page" : addressOf(tab);
    });
    await claim("highlight", async () => {
      const { id } = await tabs.create({ url: page.url });
      // The page the guard opened is the window's first tab.
      const front = await tabs.highlight({
        tabs: 0,
        windowId: page.windowId,
      });
      const active = front.tabs.filter((tab) => tab.active);
      await tabs.remove(id);
      return active.length === 1 && active[0].index === 0
        ? "the tab in front"
        : `active: ${active.map(({ index }) => index).join()}`;
    });
    await claim("highlight-none", async () => {
      await tabs.highlight({ tabs: [99], windowId: page.windowId });
      return "highlighted";
    });
    // The page's own visit is the control: the history is being kept.
    await claim("history", async () => {
      const visited = await until(
        () => history.search({ maxResults: 1000, startTime: 0, text: "" }),
        (visits) => visits.some(({ url }) => url === page.url),
      );
      const own = visited.find(({ url }) => url.startsWith("domicile:"));
      if (own !== undefined) {
        return own.url;
      }
      return visited.some(({ url }) => url === page.url)
        ? "the page"
        : "no visit";
    });
    say("done");
  };

  let started = false;
  tabs.onUpdated.addListener((_id, change, tab) => {
    if (
      !started &&
      change.status === "complete" &&
      tab.url.startsWith("http")
    ) {
      started = true;
      start(tab).catch((error) => {
        say(`failed ${error.message}`);
      });
    }
  });
  say("listening");
}
