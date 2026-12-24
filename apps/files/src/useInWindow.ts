import type { CSSProperties, RefObject } from "react";
import { useEffect, useMemo, useRef, useState } from "react";

import type { Entry } from "./entry";
import type { Layout, Range } from "./in-window";
import { FEW, rangeAround, rangeFor, roomOf } from "./in-window";
import { layoutIn } from "./on-screen";

type Options = {
  entries: readonly Entry[];
  /** The path of the file the keys move from, which is on the page. */
  focusable: string | undefined;
  /** The layout until it can be measured. */
  guess: Layout;
  /** Whether that file is being given a new name. */
  naming: boolean;
  /** Whether all are as tall as each other, which this needs. */
  same: boolean;
  scroller: RefObject<HTMLElement | null>;
};

/** What of a great many files is on the page, and what the box they are in has. */
type InWindow = {
  /** The files on the page, and where each is among all, when not all are. */
  shown: readonly { entry: Entry; index: number | undefined }[];
  props: {
    "data-from"?: number;
    "data-pitch"?: number;
    ref: RefObject<HTMLDivElement | null>;
    style?: CSSProperties;
  };
};

/**
 * Keeps on the page only the files in sight and some around them, once there
 * are a great many: a page takes seconds to change with 100,000 on it.
 */
export const useInWindow = ({
  entries,
  focusable,
  guess,
  naming,
  same,
  scroller,
}: Options): InWindow => {
  const box = useRef<HTMLDivElement>(null);
  const count = entries.length;
  const many = same && count > FEW;
  const at = useMemo(
    () =>
      many ? entries.findIndex(({ path }) => path === focusable) : undefined,
    [entries, focusable, many],
  );
  const [layout, setLayout] = useState(guess);
  const [range, setRange] = useState(() => rangeAround(at ?? 0, guess, count));
  // The file the keys go to is there to take the focus, which scrolls to it.
  const [was, setWas] = useState({ at, naming });
  if (at !== was.at || naming !== was.naming) {
    setWas({ at, naming });
    if (at !== undefined && at >= 0 && !isIn(at, range)) {
      setRange(rangeAround(at, layout, count));
    }
  }

  useEffect(() => {
    const [element, files] = [scroller.current, box.current];
    if (many && element !== null && files !== null) {
      const look = () => {
        if (element.clientHeight === 0) {
          return; // Not laid out, so nothing can be told.
        }
        const measured = layoutIn(files) ?? guess;
        const top =
          element.getBoundingClientRect().top -
          files.getBoundingClientRect().top;
        const next = rangeFor(
          { bottom: top + element.clientHeight, top },
          measured,
          count,
          range,
        );
        const { activeElement } = document;
        if (!isSame(measured, layout)) {
          setLayout(measured);
        }
        // A name being typed is kept, as when anything else takes the focus.
        if (
          naming &&
          at !== undefined &&
          !isIn(at, next) &&
          activeElement instanceof HTMLElement &&
          files.contains(activeElement)
        ) {
          activeElement.blur();
        }
        setRange(next);
      };
      const resized = new ResizeObserver(look);
      resized.observe(element);
      element.addEventListener("scroll", look, { passive: true });
      return () => {
        resized.disconnect();
        element.removeEventListener("scroll", look);
      };
    } else {
      return undefined;
    }
  }, [at, count, guess, layout, many, naming, range, scroller]);

  if (many) {
    // Fewer files than a moment ago can be fewer than were scrolled past.
    const { from, to } =
      range.from < count
        ? { from: range.from, to: Math.min(range.to, count) }
        : rangeAround(count - 1, layout, count);
    const { above, below } = roomOf({ from, to }, layout, count);
    return {
      props: {
        "data-from": from,
        "data-pitch": layout.pitch,
        ref: box,
        style: { paddingBlock: `${above}px ${below}px` },
      },
      shown: entries
        .slice(from, to)
        .map((entry, index) => ({ entry, index: from + index })),
    };
  } else {
    return {
      props: { ref: box },
      shown: entries.map((entry) => ({ entry, index: undefined })),
    };
  }
};

const isIn = (index: number, { from, to }: Range): boolean =>
  index >= from && index < to;

/** Whether `a` is `b`, but for how finely a page can be measured. */
const isSame = (a: Layout, b: Layout): boolean =>
  a.columns === b.columns && Math.abs(a.pitch - b.pitch) < 0.5;
