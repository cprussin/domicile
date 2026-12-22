// The scanner's own scan button. SANE sends no word of a press, so the button
// is read over and over while nothing else is going on.

import { useEffect, useEffectEvent } from "react";

import { isPressed } from "./driver";
import type { ScannerOption } from "./scanner-service";

type Options = {
  /** Whether to read it now. */
  watching: boolean;
  /** Reads the scanner's options again. */
  refresh: () => Promise<readonly ScannerOption[]>;
  onPress: () => void;
  onFailure: (error: unknown) => void;
  /** Milliseconds between two reads. */
  every?: number;
};

export const useScanButton = ({
  every = 700,
  onFailure,
  onPress,
  refresh,
  watching,
}: Options): void => {
  const read = useEffectEvent(refresh);
  const press = useEffectEvent(onPress);
  const failed = useEffectEvent(onFailure);
  useEffect(() => {
    if (watching) {
      let stopped = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      // Held since before the watch began, it says nothing new.
      let held = true;
      const look = () => {
        read().then(
          (options) => {
            if (!stopped) {
              const pressed = isPressed(options);
              if (pressed && !held) {
                press();
              }
              held = pressed;
              timer = setTimeout(look, every);
            }
          },
          // A scanner that can't be read is left alone until the next scan.
          (error: unknown) => {
            if (!stopped) {
              failed(error);
            }
          },
        );
      };
      look();
      return () => {
        stopped = true;
        clearTimeout(timer);
      };
    } else {
      return undefined;
    }
  }, [watching, every]);
};
