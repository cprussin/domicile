// Which chapter's window the desk shows, as the visitor moves around it by
// hand or by the tour.

type Options = {
  /** Whether `frame` is on screen; injectable for tests. */
  visible?: (frame: Element) => boolean;
  /** Runs `look` before the next paint; injectable for tests. */
  later?: (look: () => void) => void;
};

/** The chapter a frame's page is, by its slug, if it's one of this site's. */
const chapterOf = (frame: Element): string | undefined => {
  const asked = URL.parse(
    frame.getAttribute("data-asked") ?? "",
    window.location.href,
  );
  const [, desk, slug, rest] = asked?.pathname.split("/") ?? [];
  return asked?.origin === window.location.origin &&
    desk === "desk" &&
    rest === undefined
    ? slug
    : undefined;
};

/**
 * Calls `onChapter` with the index of the chapter in `slugs` whose window is
 * on screen, whenever that changes; returns its watcher. With none on screen,
 * or several at once as in the overview, it calls nothing.
 */
export const watchChapters = (
  mountedIn: HTMLElement,
  slugs: readonly string[],
  onChapter: (index: number) => void,
  {
    visible = (frame) => frame.checkVisibility(),
    later = (look) => {
      requestAnimationFrame(look);
    },
  }: Options = {},
): MutationObserver => {
  let shown = 0;
  let looking = false;
  const look = () => {
    looking = false;
    const onScreen = new Set(
      [...mountedIn.querySelectorAll("webview > iframe")]
        .filter(visible)
        .map(chapterOf)
        .filter((slug) => slug !== undefined && slugs.includes(slug)),
    );
    const [only] = onScreen;
    const index = only === undefined ? -1 : slugs.indexOf(only);
    if (onScreen.size === 1 && index !== shown) {
      shown = index;
      onChapter(index);
    }
  };
  const watcher = new MutationObserver(() => {
    if (!looking) {
      looking = true;
      later(look);
    }
  });
  watcher.observe(mountedIn, {
    attributeFilter: ["class", "data-asked", "hidden", "style"],
    childList: true,
    subtree: true,
  });
  return watcher;
};

/** The window showing chapter `slug`'s page, if it's open. */
export const chapterWindow = (
  mountedIn: HTMLElement,
  slug: string,
): Element | undefined =>
  [...mountedIn.querySelectorAll("webview > iframe")].find(
    (frame) => chapterOf(frame) === slug,
  )?.parentElement ?? undefined;
