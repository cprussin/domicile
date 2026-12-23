import type { RefObject } from "react";
import { useEffect, useRef, useState } from "react";

import type { Entry } from "./entry";
import type { Thumbnail, Thumbnails } from "./thumbnails";

type Shown = {
  /** Shows `picture`, a small PNG in base64, from now on. */
  keep: (picture: string) => void;
  ref: RefObject<HTMLSpanElement | null>;
  shown: Thumbnail | undefined;
};

/**
 * What `entry` shows as, asked for once the element of `ref` is near the view.
 * The last one stays until a changed file has another.
 */
export const useThumbnail = (thumbnails: Thumbnails, entry: Entry): Shown => {
  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState<Thumbnail | undefined>(undefined);
  useEffect(() => {
    let current = true;
    const observer = new IntersectionObserver(
      (records) => {
        if (records.some(({ isIntersecting }) => isIntersecting)) {
          observer.disconnect();
          thumbnails.of(entry).then(
            (made) => {
              if (current) {
                setShown(made);
              }
            },
            (error: unknown) => {
              // biome-ignore lint/suspicious/noConsole: it shows as its icon; say why
              console.error(`cannot make a thumbnail of ${entry.path}`, error);
            },
          );
        }
      },
      { rootMargin: "50% 0%" },
    );
    if (ref.current !== null) {
      observer.observe(ref.current);
    }
    return () => {
      current = false;
      observer.disconnect();
    };
  }, [entry, thumbnails]);
  const keep = (picture: string) => {
    thumbnails.keep(entry, picture).then(setShown, (error: unknown) => {
      // biome-ignore lint/suspicious/noConsole: it shows as its icon; say why
      console.error(`cannot keep a thumbnail of ${entry.path}`, error);
    });
  };
  return { keep, ref, shown };
};
