// The shell guard-shell-sites.sh runs. It may read, and use as the user, the
// site at `?page=` alone, whose page frames another. The guard opens the page's
// window, as `domicile open` does.
//
// Logs to the console, which the engine writes to its log:
//
//   GUARD shell-loaded     the module ran
//   GUARD fetch …          its own page: "answered", or why not
//   GUARD away …           an address of its own that redirects to the other
//   GUARD hashed …         its own, with a hash for the other site
//   GUARD targets …        how many links and controls the page lists
//   GUARD counted …        how many buttons the page counts
//   GUARD found …          how many matches find() counts, in page and frame
//   GUARD outlined …       whether the page's button was outlined
//   GUARD left targets …   what the window lists once it shows the other site
//   GUARD left counted …   what it counts there
//   GUARD left outlined …  whether a button was outlined there
//   GUARD done             nothing is left to try

const wait = (milliseconds) =>
  new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });

const said = async (what, answer) => {
  try {
    console.log(`GUARD ${what} ${await answer()}`);
  } catch (refusal) {
    // Without Blink's own words before it, which name the call.
    const why = refusal.message.replace(/^Failed to execute .*?': /, "");
    console.log(`GUARD ${what} refused: ${why}`);
  }
};

export const HostShell = (_root, host) => {
  const page = new URLSearchParams(location.search).get("page");
  const other = page.replace("127.0.0.1", "localhost");
  let outlined = false;

  const fetched = async (address, hashed) => {
    await host.fetchWithCookies(address, "GET", [], null, hashed);
    return "answered";
  };

  // Whether the view says a button is outlined in the next few seconds.
  const outlines = async () => {
    outlined = false;
    await wait(3000);
    return outlined;
  };

  const run = async (id, view) => {
    await said("fetch", () => fetched(page, null));
    await said("away", () => fetched(page.replace("/page", "/away"), null));
    await said("hashed", () => fetched(page, new URL(other).origin));
    // The page and its frame have loaded by now in all but the slowest run.
    await wait(5000);
    const targets = async () =>
      (await host.browserWindowHintTargets(id)).length;
    await said("targets", targets);
    await said("counted", () => view.countMatches("button"));
    await said("found", async () => {
      view.find("in the");
      await wait(2000);
      return view.findMatches;
    });
    view.addEventListener("domicile-outlines", () => {
      outlined ||= view.outlines().total > 0;
    });
    const outlining = outlines();
    view.outline([], "button");
    await said("outlined", () => outlining);
    view.src = other;
    await wait(5000);
    await said("left targets", targets);
    await said("left counted", () => view.countMatches("button"));
    await said("left outlined", outlines);
    console.log("GUARD done");
  };

  let started = false;
  host.addEventListener("browserwindowschanged", () => {
    const opened = (host.browserWindows ?? []).find(({ url }) => url === page);
    if (opened !== undefined && !started) {
      started = true;
      const view = document.createElement("webview");
      view.style.display = "block";
      view.style.inlineSize = "800px";
      view.style.blockSize = "600px";
      view.setAttribute("window", opened.id);
      document.body.append(view);
      void run(opened.id, view);
    }
  });

  console.log("GUARD shell-loaded");
};
