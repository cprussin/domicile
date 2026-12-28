// The offscreen document of guard-extension-chrome-windows.sh's fixture: opens
// a window at the address `?open=` names, by a link. window.open() goes the
// same way. It also shows the site's `/frame`, which opens the address it is
// given and one of the site's.
//
// Read from `globalThis` because the repo's linter does not know the
// extension global `chrome`.
// A block, so its names stay its own rather than the page's globals.
{
  const follow = (address, target) => {
    const link = document.createElement("a");
    link.href = address;
    link.rel = "opener";
    link.target = target;
    document.body.append(link);
    link.click();
  };

  const page = new URLSearchParams(location.search).get("open");
  follow(page, "_blank");

  const frame = new URL("/frame", page);
  frame.searchParams.set(
    "open",
    globalThis.chrome.runtime.getURL("private.html"),
  );
  follow(frame.href, "site");
}
