import type { RefObject } from "react";
import { useLayoutEffect, useState } from "react";

import type { Page } from "./on-screen";
import { FIRST_PAGE, pageAt } from "./on-screen";

/**
 * The page a list of `count` equally high rows is scrolled to, kept as its
 * scroller scrolls and resizes. The list must be as high as all its rows,
 * drawn or not.
 */
export const useScrolledPage = (
  scroller: RefObject<HTMLElement | null>,
  list: RefObject<HTMLElement | null>,
  count: number,
): Page => {
  const [page, setPage] = useState(FIRST_PAGE);

  useLayoutEffect(() => {
    const view = scroller.current;
    const rows = list.current;
    if (view === null || rows === null) {
      throw new Error("Measured a list that is not mounted");
    } else {
      const measure = () => {
        const next = pageAt({
          count,
          height: rows.clientHeight,
          scrolled: view.scrollTop - rows.offsetTop,
          visible: view.clientHeight,
        });
        // Keeps the same page, so scrolling within it draws nothing again.
        setPage((last) =>
          last.at === next.at && last.holds === next.holds ? last : next,
        );
      };
      measure();
      view.addEventListener("scroll", measure, { passive: true });
      const resizes = new ResizeObserver(measure);
      resizes.observe(view);
      return () => {
        view.removeEventListener("scroll", measure);
        resizes.disconnect();
      };
    }
  }, [scroller, list, count]);

  return page;
};
