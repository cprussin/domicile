import type { Launch } from "@domicile-desktop/manganese-launcher/launch";
import { LaunchKind } from "@domicile-desktop/manganese-launcher/launch";
import { useCallback, useLayoutEffect, useRef, useState } from "react";

/**
 * What the launcher picked, held until it has closed: the last pick of each
 * opening. A launcher reopened as it closes can pick again before it reports
 * closing. A row still takes presses as it closes, so a double click picks
 * twice.
 *
 * @param open - whether the launcher is open.
 */
export const useLauncherPicks = (
  open: boolean,
  launch: (pick: Launch) => void,
): {
  /** Whether a pick held asks what to open a file with, in a dialog. */
  asks: boolean;
  /** Holds `pick`, in place of any other of this opening. */
  picked: (pick: Launch) => void;
  /** Launches each pick held, oldest first. */
  launchPicks: () => void;
} => {
  const [asks, setAsks] = useState(false);
  // Refs, as nothing renders from them.
  const earlier = useRef<readonly Launch[]>([]);
  const latest = useRef<Launch | undefined>(undefined);
  const taken = useCallback((): readonly Launch[] => {
    const held =
      latest.current === undefined
        ? earlier.current
        : [...earlier.current, latest.current];
    earlier.current = [];
    latest.current = undefined;
    return held;
  }, []);
  useLayoutEffect(() => {
    if (open) {
      earlier.current = taken();
    }
  }, [open, taken]);
  const picked = useCallback((pick: Launch) => {
    latest.current = pick;
    if (pick.kind === LaunchKind.OpenedWith) {
      setAsks(true);
    }
  }, []);
  const launchPicks = useCallback(() => {
    setAsks(false);
    for (const pick of taken()) {
      launch(pick);
    }
  }, [launch, taken]);
  return { asks, launchPicks, picked };
};
