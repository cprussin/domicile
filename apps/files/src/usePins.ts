import { useEffect, useMemo, useState } from "react";

import type { Pins } from "./pins";
import { movedTo } from "./pins";

/** What changes the pinned folders. */
export type PinAct = {
  /** Moves the one at `path` to where the one at `target` is. */
  onMove: (path: string, target: string) => void;
  onPin: (path: string) => void;
  onUnpin: (path: string) => void;
};

/** The folders pinned, also in another window, and what changes them. */
export const usePins = (
  pins: Pins,
): { act: PinAct; pinned: readonly string[] } => {
  const [pinned, setPinned] = useState(() => pins.read());
  useEffect(() => {
    const read = () => {
      setPinned(pins.read());
    };
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener("storage", read);
    };
  }, [pins]);
  const act = useMemo(() => {
    const change = (
      changed: (paths: readonly string[]) => readonly string[],
    ) => {
      // From what is kept, which another window may have just changed.
      const next = changed(pins.read());
      pins.write(next);
      setPinned(next);
    };
    return {
      onMove: (path: string, target: string) => {
        change((paths) => movedTo(paths, path, target));
      },
      onPin: (path: string) => {
        change((paths) => (paths.includes(path) ? paths : [...paths, path]));
      },
      onUnpin: (path: string) => {
        change((paths) => paths.filter((each) => each !== path));
      },
    };
  }, [pins]);
  return { act, pinned };
};
