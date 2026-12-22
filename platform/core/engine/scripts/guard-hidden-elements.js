// The shell for guard-hidden-elements.sh. It draws three <webview>s, `a` and
// `b` on one site and `c` on another, hides the page's `.promo` from a, and
// logs which pages show it after each step. The page says so in its address;
// see guard-hidden-elements-page.py.
//
// `?page=` is the page's address, without its query.
//
// It logs to the console, which the engine writes to its log:
//
//   GUARD shell-loaded               this module ran
//   GUARD refused bad=X brace=X      what hideElement threw for a selector
//                                    that does not parse, and one with a brace
//   GUARD hidden step=N NAME=X…      what each step read
//   GUARD hidden waiting             done but for the last step, which waits
//                                    for the command socket
//   GUARD hidden failed WHY          a step threw
//
// Everything is inside `HostShell`, which Domicile's document calls once the
// module loads.

export const HostShell = () => {
  const say = (what) => {
    console.log(`GUARD ${what}`);
  };

  const page = new URLSearchParams(location.search).get("page");
  if (page === null) {
    throw new Error("guard-hidden-elements: ?page= is required");
  }
  const elsewhere = new URL(page);
  elsewhere.hostname = "localhost";

  document.body.style.margin = "0";
  document.body.style.display = "flex";
  document.body.style.blockSize = "100vh";

  const view = () => {
    const made = document.createElement("webview");
    made.style.flex = "1";
    made.style.border = "0";
    document.body.append(made);
    return made;
  };
  const a = view();
  const b = view();
  const c = view();

  // Resolves once `shown` satisfies `is`, checked at each `event`.
  const until = (shown, event, is) =>
    new Promise((resolve) => {
      const check = () => {
        if (is()) {
          shown.removeEventListener(event, check);
          resolve();
        }
      };
      shown.addEventListener(event, check);
      check();
    });

  // What the page in `shown` last said, as `first` or `now`.
  const said = (shown, what) =>
    new URLSearchParams(shown.url.split("#")[1] ?? "").get(what);

  // Loads the page in `shown` as `as`, and resolves how its first script
  // found the element.
  const load = async (shown, address, as) => {
    shown.setAttribute("src", `${address}?as=${as}`);
    await until(
      shown,
      "domicile-page-change",
      () => shown.url.includes(`?as=${as}#`) && said(shown, "first") !== null,
    );
    return said(shown, "first");
  };

  const becomes = (shown, now) =>
    until(shown, "domicile-page-change", () => said(shown, "now") === now);

  const listed = (shown) => Object.keys(shown.hiddenElements()).length;

  const lists = (shown, count) =>
    until(shown, "domicile-site-privacy-change", () => listed(shown) === count);

  const thrown = (hide) => {
    try {
      hide();
      return "none";
    } catch (error) {
      return error.name;
    }
  };

  const run = async () => {
    // 1. Nothing hidden yet.
    const [a1, b1, c1] = await Promise.all([
      load(a, page, "a1"),
      load(b, page, "b1"),
      load(c, elsewhere.href, "c1"),
    ]);
    say(`hidden step=1 a=${a1} b=${b1} c=${c1}`);
    say(
      `refused bad=${thrown(() => a.hideElement("[", "x"))} ` +
        `brace=${thrown(() => a.hideElement('[title="{"]', "x"))}`,
    );

    // 2. Hidden from a: in both of the site's open pages, with no load. The
    // other site's page loads again to say what it shows now.
    a.hideElement(".promo", "Subscribe");
    await becomes(a, "hidden");
    await becomes(b, "hidden");
    const c2 = await load(c, elsewhere.href, "c2");
    await lists(b, 1);
    say(
      `hidden step=2 a=hidden b=hidden c=${c2} ` +
        `named=${b.hiddenElements()[".promo"]} listed=${listed(b)}`,
    );

    // 3. From the first style of a page the site loads.
    say(`hidden step=3 a=${await load(a, page, "a3")}`);

    // 4. Shown, though still listed, in a window whose blocking is off.
    a.setBlockAdsAndTrackers("off", "window");
    await until(
      a,
      "domicile-site-privacy-change",
      () => a.blockAdsAndTrackers === "off",
    );
    const a4 = await load(a, page, "a4");
    say(`hidden step=4 a=${a4} listed=${listed(a)}`);
    a.setBlockAdsAndTrackers(null, "window");

    // 5. Shown again from b, with no load.
    b.showElement(".promo");
    await becomes(b, "shown");
    await lists(b, 0);
    say(`hidden step=5 b=shown listed=${listed(b)}`);

    // 6. Hidden once more, for the guard to show from the command socket as
    // the Settings app does.
    b.hideElement(".promo", "Subscribe");
    await becomes(b, "hidden");
    say("hidden waiting");
    await becomes(b, "shown");
    say("hidden step=6 b=shown");
  };

  run().catch((error) => {
    say(`hidden failed ${error}`);
  });

  say("shell-loaded");
};
