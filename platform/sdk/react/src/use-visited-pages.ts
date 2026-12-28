import type { VisitedPage } from "@domicile-desktop/sdk/desktop/browser";
import { logger } from "@domicile-desktop/sdk/logger";
import { useEffect, useState } from "react";

const log = logger("visited-pages");

const NONE: readonly VisitedPage[] = [];

/**
 * The visited pages `suggest` finds for `text`, asked again as it changes, for
 * a box that offers them as the user types.
 *
 * `suggest` is `browser.suggestPages` for the profile the box opens pages in.
 * Memoize it: a new function asks again. It is asked for an empty `text` too,
 * which has the browser read the history before the user types.
 */
export const useVisitedPages = (
  suggest: (text: string) => Promise<readonly VisitedPage[]>,
  text: string,
): readonly VisitedPage[] => {
  const [found, setFound] = useState({ pages: NONE, suggest });

  useEffect(() => {
    let current = true;
    suggest(text).then(
      (pages) => {
        if (current) {
          setFound({ pages, suggest });
        }
      },
      (error: unknown) => {
        log.error("The browser could not search the history", error);
      },
    );
    return () => {
      current = false;
    };
  }, [suggest, text]);

  // Another profile's pages are never shown, even until this one's answer.
  return found.suggest === suggest ? found.pages : NONE;
};
