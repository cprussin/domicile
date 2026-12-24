import { afterEach, beforeEach, expect, test } from "bun:test";

import { watchChapters } from "./chapter-watch";

/** happy-dom's own handle on the page's address. */
const happyDom = (
  window as unknown as { happyDOM: { setURL: (url: string) => void } }
).happyDOM;

beforeEach(() => {
  happyDom.setURL("https://domicile-desktop.com/");
});

afterEach(() => {
  happyDom.setURL("about:blank");
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A desk with a window per page, all hidden. */
const desk = (pages: readonly string[]) => {
  const root = document.createElement("div");
  const frames = pages.map((page) => {
    const view = document.createElement("webview");
    const frame = document.createElement("iframe");
    frame.setAttribute("data-asked", page);
    frame.hidden = true;
    view.append(frame);
    root.append(view);
    return frame;
  });
  return { frames, root };
};

const watching = (root: HTMLElement, slugs: readonly string[]) => {
  const seen: number[] = [];
  const watcher = watchChapters(root, slugs, (index) => seen.push(index), {
    later: (look) => {
      setTimeout(() => look(), 0);
    },
    visible: (frame) => !(frame as HTMLElement).hidden,
  });
  return { seen, watcher };
};

test("says which chapter's window comes on screen", async () => {
  const { frames, root } = desk(["/desk/compositor", "/desk/lighter"]);
  const { seen, watcher } = watching(root, ["compositor", "lighter"]);

  frames[1]?.toggleAttribute("hidden", false);
  await settle();
  await settle();

  expect(seen).toEqual([1]);
  watcher.disconnect();
});

test("says nothing while several chapters show at once, as in the overview", async () => {
  const { frames, root } = desk(["/desk/compositor", "/desk/lighter"]);
  const { seen, watcher } = watching(root, ["compositor", "lighter"]);

  for (const frame of frames) {
    frame.toggleAttribute("hidden", false);
  }
  await settle();
  await settle();

  expect(seen).toEqual([]);
  watcher.disconnect();
});

test("another site's page named like a chapter isn't that chapter", async () => {
  const { frames, root } = desk(["https://example.com/desk/lighter"]);
  const { seen, watcher } = watching(root, ["compositor", "lighter"]);

  frames[0]?.toggleAttribute("hidden", false);
  await settle();
  await settle();

  expect(seen).toEqual([]);
  watcher.disconnect();
});
