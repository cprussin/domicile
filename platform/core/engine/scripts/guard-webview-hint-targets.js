// The shell guard-webview-hint-targets.sh runs: it draws each browser window
// the desk lists, lists the links and controls in the one at `?page=`, and
// presses each: the link for a new window, the rest in place. The guard opens
// that window through the engine's command socket, as `domicile open` does.
//
// Logs to the console, which the engine writes to its log:
//
//   GUARD shell-loaded            the module ran
//   GUARD unknown-window name=…   what listing a window that isn't there threw
//   GUARD targets page=… frame=… links=…
//                                 how many the page has outside its iframe, in
//                                 it, and of them all, how many are links
//   GUARD pressed …/…             how many were pressed, of how many
//   GUARD gone pressed=…          whether an element that isn't there was
//   GUARD stale pressed=…         how many of them were once the window showed
//                                 another page
//   GUARD done                    nothing is left to press
//   GUARD failed …                a call rejected
//
// `?want=` is how many to wait for. The page's iframe answers a moment after
// the page does, so the first list can be short of it.

export const HostShell = (_root, host) => {
  const say = (what) => {
    console.log(`GUARD ${what}`);
  };

  const asked = new URLSearchParams(location.search);
  const page = asked.get("page");
  const want = Number(asked.get("want"));
  const wait = (milliseconds) =>
    new Promise((resolve) => {
      setTimeout(resolve, milliseconds);
    });

  // The targets, once there are as many as wanted or the page has had its
  // time.
  const listed = async (id, tries) => {
    const targets = await host.browserWindowHintTargets(id);
    if (targets.length >= want || tries === 0) {
      return targets;
    } else {
      await wait(250);
      return listed(id, tries - 1);
    }
  };

  const run = async (id, view) => {
    try {
      await host.browserWindowHintTargets("not-a-window");
      say("unknown-window name=none");
    } catch (error) {
      say(`unknown-window name=${error.name}`);
    }
    // The page has loaded by now in all but the slowest run, which the tries
    // cover. The control wants none, so it waits here.
    await wait(5000);
    const targets = await listed(id, 40);
    // The page's own come first.
    const own = targets[0]?.ref.split(":")[0];
    const inFrame = targets.filter(
      ({ ref }) => ref.split(":")[0] !== own,
    ).length;
    const links = targets.filter(({ link }) => link).length;
    say(
      `targets page=${targets.length - inFrame} frame=${inFrame} links=${links}`,
    );
    const pressed = [];
    for (const { link, ref } of targets) {
      pressed.push(await host.pressBrowserWindowTarget(id, ref, link));
    }
    say(`pressed ${pressed.filter(Boolean).length}/${targets.length}`);
    say(
      `gone pressed=${await host.pressBrowserWindowTarget(id, `${own ?? "1"}:99999999`, false)}`,
    );
    // The same page from another site, whose elements have the same numbers in
    // a renderer of its own.
    view.src = page.replace("127.0.0.1", "localhost");
    await wait(5000);
    const stale = [];
    for (const { ref } of targets) {
      stale.push(await host.pressBrowserWindowTarget(id, ref, false));
    }
    say(
      `stale pressed=${stale.filter(Boolean).length} moved=${view.url !== page}`,
    );
    say("done");
  };

  // `window` is set before the element enters the document, when it asks for
  // its page. A window can be listed before it has an address.
  const drawn = new Map();
  let started = false;
  host.addEventListener("browserwindowschanged", () => {
    for (const { id, url } of host.browserWindows ?? []) {
      if (!drawn.has(id)) {
        const view = document.createElement("webview");
        drawn.set(id, view);
        view.style.display = "block";
        view.style.inlineSize = "800px";
        view.style.blockSize = "600px";
        view.setAttribute("window", id);
        document.body.append(view);
      }
      if (url === page && !started) {
        started = true;
        run(id, drawn.get(id)).catch((error) => {
          say(`failed ${error}`);
        });
      }
    }
  });

  say("shell-loaded");
};
