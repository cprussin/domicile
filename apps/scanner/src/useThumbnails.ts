// A small picture of each page, since the pages themselves are too large to
// show many of.

import { useCallback, useEffect, useRef, useState } from "react";

import type { Page } from "./documents";
import { cutRecipe } from "./recipe";
import type { PageMaker } from "./scanner-service";

/** The most pixels a side, twice what the largest tiles take. */
const LONGEST = 640;

type Options = {
  pages: readonly Pick<Page, "dpi" | "path">[];
  maker: Pick<PageMaker, "develop" | "remove">;
  /** Hears why a page can't be shown. */
  onFailure: (error: unknown) => void;
};

export type Thumbnails = {
  /** The small picture's path, once it is made. */
  of: (path: string) => string | undefined;
  /** Deletes them all. */
  clear: () => void;
};

export const useThumbnails = ({
  maker,
  onFailure,
  pages,
}: Options): Thumbnails => {
  const [made, setMade] = useState<ReadonlyMap<string, string>>(new Map());
  const asked = useRef(new Set<string>());

  useEffect(() => {
    for (const { dpi, path } of pages) {
      if (!asked.current.has(path)) {
        asked.current.add(path);
        maker.develop(path, cutRecipe(dpi, false, {}), LONGEST).then(
          ({ page }) => {
            setMade((all) => new Map(all).set(path, page.path));
          },
          (error: unknown) => {
            onFailure(error);
          },
        );
      }
    }
  }, [maker, onFailure, pages]);

  return {
    clear: useCallback(() => {
      asked.current.clear();
      setMade(new Map());
      if (made.size > 0) {
        maker.remove([...made.values()]).catch((error: unknown) => {
          // biome-ignore lint/suspicious/noConsole: the pictures are not shown again
          console.error("cannot delete the small pictures", error);
        });
      }
    }, [made, maker]),
    of: useCallback((path) => made.get(path), [made]),
  };
};
