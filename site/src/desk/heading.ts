/** How long a move the tour asked for may take to land, at most. */
export const LANDS_WITHIN = 1500;

/**
 * Where the tour's heading, so chapters the desk passes on the way, or the one
 * it's leaving, don't pull the tour back while a move is still sliding in.
 */
export const heading = (now: () => number = () => performance.now()) => {
  let target: { index: number; until: number } | undefined;
  // The chapter the desk last showed, heeded or not.
  let latest: number | undefined;
  return {
    /** The tour asked the desk for chapter `index`. */
    go: (index: number): void => {
      target = { index, until: now() + LANDS_WITHIN };
    },
    /**
     * Once a move has had `LANDS_WITHIN` to land and hasn't, the chapter the
     * desk is really on: it may never move, with its overview or launcher
     * open, or have moved elsewhere meanwhile.
     */
    landed: (): number | undefined => {
      if (target === undefined || now() < target.until) {
        return undefined;
      } else {
        target = undefined;
        return latest;
      }
    },
    /** Whether the desk showing chapter `index` is news for the tour. */
    shown: (index: number): boolean => {
      latest = index;
      if (target === undefined || now() >= target.until) {
        target = undefined;
        return true;
      } else if (index === target.index) {
        target = undefined;
        return true;
      } else {
        return false;
      }
    },
  };
};
