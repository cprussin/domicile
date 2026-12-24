// Fixture for guard-extension-move-tab.sh: once a page has loaded, moves its tab
// as the extension Detach Tab does, `windows.create({tabId, state})` and then
// `tabs.move(tabId, {windowId, index: -1})` back, and logs what Chrome's calls
// and events said:
//
//   GUARD before tab=<id> window=<id>    the tab, in the desk's own window
//   GUARD moved window=<id> type=<type> tabs=<ids>
//                                        what windows.create resolved with
//   GUARD kept mark=<mark>               the mark left in the page before it
//                                        moved: a reload would drop it
//   GUARD back window=<id>               the tab, as tabs.move resolved with it
//   GUARD refused <message>              tabs.move's error for a popup window
//   GUARD stayed window=<id>             the tab after that refusal
//   GUARD captured <answer>              what captureVisibleTab said of the tab
//                                        closed under it: `image`, its error, or
//                                        `nothing` when it never answered
//   GUARD done
//   GUARD heard <event> …                an event, whenever it came
//   GUARD failed <message>               a call failed that should not have
//
// Read from `globalThis` because the repo's linter does not know the
// extension global `chrome`.
// A block, so its names stay its own rather than the page's globals.
{
  const { action, runtime, scripting, tabs, windows } = globalThis.chrome;

  const say = (what) => {
    console.log(`GUARD ${what}`);
  };

  windows.onCreated.addListener((window) => {
    say(`heard created window=${window.id}`);
  });
  windows.onRemoved.addListener((window) => {
    say(`heard removed window=${window}`);
  });
  tabs.onDetached.addListener((tab, { oldWindowId }) => {
    say(`heard detached tab=${tab} window=${oldWindowId}`);
  });
  tabs.onAttached.addListener((tab, { newWindowId }) => {
    say(`heard attached tab=${tab} window=${newWindowId}`);
  });

  /** Runs `func` in the tab's page and resolves with what it returned. */
  const inPage = (tab, func) =>
    scripting
      .executeScript({ func, target: { tabId: tab } })
      .then(([{ result }]) => result);

  const moveThereAndBack = async (tab, desk) => {
    say(`before tab=${tab} window=${desk}`);
    await inPage(tab, () => {
      globalThis.guardMark = "kept";
    });

    const made = await windows.create({ state: "maximized", tabId: tab });
    const held = made.tabs.map(({ id }) => id).join(",");
    say(`moved window=${made.id} type=${made.type} tabs=${held}`);
    say(`kept mark=${await inPage(tab, () => globalThis.guardMark)}`);

    const back = await tabs.move(tab, { index: -1, windowId: desk });
    say(`back window=${back.windowId}`);

    // The control: Chrome refuses a move into a popup window.
    const popup = await windows.create({ type: "popup", url: "about:blank" });
    await tabs.move(tab, { index: -1, windowId: popup.id }).then(
      () => {
        say("not refused");
      },
      (error) => {
        say(`refused ${error.message}`);
      },
    );
    say(`stayed window=${(await tabs.get(tab)).windowId}`);
    say(`captured ${await captureAsItCloses(tab, desk)}`);
    say("done");
  };

  const captureAsItCloses = async (tab, window) => {
    const captured = tabs.captureVisibleTab(window).then(
      () => "image",
      (error) => error.message,
    );
    await tabs.remove(tab);
    return Promise.race([
      captured,
      new Promise((resolve) => {
        setTimeout(resolve, 5000, "nothing");
      }),
    ]);
  };

  let started = false;
  runtime.onMessage.addListener((_message, { tab }) => {
    if (!started) {
      started = true;
      moveThereAndBack(tab.id, tab.windowId).catch((error) => {
        say(`failed ${error.message}`);
      });
    }
  });

  // Badged only once the listeners are registered: the shell waits for the
  // badge before the guard opens the page.
  action.setBadgeText({ text: "on" }).catch((error) => {
    say(`failed ${error.message}`);
  });
}
