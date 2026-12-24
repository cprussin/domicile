import type { DomicilePointedElement } from "@domicile-desktop/sdk/domicile-host";
import { logger } from "@domicile-desktop/sdk/logger";
import { useCallback, useState } from "react";

import type { HideCounts } from "./HideChoices";
import {
  HideReach,
  hiddenParts,
  isHideable,
  sectionAround,
} from "./hide-reach";
import type { PagePicks } from "./usePagePicks";

const log = logger("browser");

type Hiding = {
  reach: HideReach;
  /** The elements around the picks, once read. */
  sections: readonly DomicilePointedElement[];
  /** How many elements are like the picks, once the engine counted them. */
  similar: number | undefined;
};

type Options = Pick<PagePicks, "matches" | "say"> & {
  /** What is picked. */
  elements: readonly DomicilePointedElement[];
  /**
   * The site to keep what is hidden for, or undefined for a page where
   * nothing can be hidden.
   */
  site: string | undefined;
  view: HTMLWebViewElement | null;
};

/** Choosing how much of what is picked to hide. */
export type HidingChoice = {
  /** Whether anything picked can be hidden. */
  can: boolean;
  close: () => void;
  counts: HideCounts;
  /** Hides it, and says so with an Undo. False if the page refused it. */
  hide: () => boolean;
  /** Undefined until {@link HidingChoice.start}. */
  now: { reach: HideReach; site: string } | undefined;
  setReach: (reach: HideReach) => void;
  /** What to outline as going, for `useOutlined`. */
  selector: string;
  /** Whether what it outlines is what will be hidden, not still a count. */
  settled: boolean;
  /** Starts choosing for `elements`. */
  start: (elements: readonly DomicilePointedElement[]) => void;
};

/**
 * The state behind a pick mode's Hide: which elements each reach takes, and
 * hiding them on the page's site. The engine counts the ones like the picks
 * first, then outlines the reach chosen.
 */
export const useHiding = ({
  elements,
  matches,
  say,
  site,
  view,
}: Options): HidingChoice => {
  const [hiding, setHiding] = useState<Hiding | undefined>(undefined);
  const can = site !== undefined && elements.some(isHideable);

  // The picks went, with their page or one at a time, or the site did.
  if (hiding !== undefined && !can) {
    setHiding(undefined);
  }
  // A count of none is from before the engine heard the question: what is
  // like a pick is at least the pick.
  if (
    hiding?.similar === undefined &&
    hiding !== undefined &&
    matches.total > 0
  ) {
    setHiding({ ...hiding, similar: matches.total });
  }

  const start = useCallback(
    (picked: readonly DomicilePointedElement[]) => {
      if (view === null) {
        throw new Error("pick mode: no page to hide a part of");
      } else {
        setHiding({
          reach: HideReach.Picked,
          sections: [],
          similar: undefined,
        });
        const refs = new Set(
          picked.filter(isHideable).flatMap((element) => {
            const ref = sectionAround(element);
            return ref === undefined ? [] : [ref];
          }),
        );
        Promise.all([...refs].map((ref) => view.elementFor(ref)))
          .then((found) => {
            const sections = found.flatMap((section) =>
              section !== null && isHideable(section) ? [section] : [],
            );
            setHiding((now) =>
              now === undefined ? undefined : { ...now, sections },
            );
          })
          .catch((error: unknown) => {
            // The page navigated away as it was read, so the choice is left out.
            log.error("Couldn't read what is around the picks", error);
          });
      }
    },
    [view],
  );

  const close = useCallback(() => {
    setHiding(undefined);
  }, []);

  const setReach = useCallback((reach: HideReach) => {
    setHiding((now) => (now === undefined ? undefined : { ...now, reach }));
  }, []);

  const partsAt = (reach: HideReach) =>
    hiddenParts(
      reach,
      reach === HideReach.Section ? (hiding?.sections ?? []) : elements,
    );

  const hide = (): boolean => {
    if (view === null || hiding === undefined || site === undefined) {
      throw new Error("pick mode: nothing chosen to hide");
    } else {
      const parts = partsAt(hiding.reach);
      const show = () => {
        for (const { selector } of parts) {
          view.showElement(selector);
        }
        say(`Shown again on ${site}`);
      };
      try {
        for (const { name, selector } of parts) {
          view.hideElement(selector, name);
        }
        setHiding(undefined);
        say(`Hidden on ${site}`, { run: show, site });
        return true;
      } catch (error: unknown) {
        // The notice says it failed, and this says why.
        log.error(`Couldn't hide a part of ${site}`, error);
        say("Couldn't hide that");
        return false;
      }
    }
  };

  const settled = hiding?.similar !== undefined;
  const sections = partsAt(HideReach.Section).length;
  return {
    can,
    close,
    counts: {
      picked: partsAt(HideReach.Picked).length,
      section: sections === 0 ? undefined : sections,
      similar: elements.some(({ similar }) => similar !== "")
        ? hiding?.similar
        : undefined,
    },
    hide,
    now:
      hiding === undefined || site === undefined
        ? undefined
        : { reach: hiding.reach, site },
    selector:
      hiding === undefined
        ? ""
        : partsAt(settled ? hiding.reach : HideReach.Similar)
            .map(({ selector }) => selector)
            .join(", "),
    setReach,
    settled,
    start,
  };
};
