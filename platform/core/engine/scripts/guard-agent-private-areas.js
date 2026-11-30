// The shell guard-agent-private-areas.sh drives: a private <webview>, a
// normal one, and two marks of what shows a private page, one in an open
// shadow root. `private_areas` must answer the private page and both marks,
// and never the normal page.

/** A <webview> at a fixed place, with `private` set before it attaches. */
const view = (left, isPrivate) => {
  const made = document.createElement("webview");
  if (isPrivate) {
    made.setAttribute("private", "");
  }
  made.style.position = "absolute";
  made.style.left = `${left}px`;
  made.style.top = "50px";
  made.style.inlineSize = "320px";
  made.style.blockSize = "200px";
  return made;
};

/** A box at a fixed place, marked as showing a private page. */
const mark = (left, top, width, height) => {
  const made = document.createElement("div");
  made.setAttribute("data-domicile-private", "");
  made.style.position = "absolute";
  made.style.left = `${left}px`;
  made.style.top = `${top}px`;
  made.style.inlineSize = `${width}px`;
  made.style.blockSize = `${height}px`;
  return made;
};

export const HostShell = (root) => {
  document.body.style.margin = "0";
  const pages = [view(100, true), view(500, false)];
  root.append(...pages, mark(100, 300, 200, 40));
  const host = document.createElement("div");
  host.attachShadow({ mode: "open" }).append(mark(300, 400, 50, 20));
  root.append(host);
  // Each page has a view to measure once it has drawn: a page runs
  // requestAnimationFrame only while it is shown, so after its second frame
  // it moves to #drawn, which the shell hears as its address changing.
  const drawn = new Set();
  const page = encodeURIComponent(
    "<p>GUARD page</p><script>requestAnimationFrame(() => " +
      'requestAnimationFrame(() => { location.hash = "drawn"; }));</script>',
  );
  for (const shown of pages) {
    shown.addEventListener("domicile-page-change", () => {
      if (shown.url.endsWith("#drawn") && !drawn.has(shown)) {
        drawn.add(shown);
        if (drawn.size === pages.length) {
          console.log("GUARD private-areas ready");
        }
      }
    });
    shown.setAttribute("src", `data:text/html,${page}`);
  }
};
