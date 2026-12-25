import { useCallback, useState } from "react";

import type { Kept } from "./kept";

/** `value` as React state, written each time it is set. `value` is a constant. */
export const useKept = <T>(
  value: Kept<T>,
): readonly [T, (change: Partial<T>) => void] => {
  const [now, setNow] = useState(value.read);
  const set = useCallback(
    (change: Partial<T>) => {
      setNow((was) => {
        const next = { ...was, ...change };
        value.write(next);
        return next;
      });
    },
    [value],
  );
  return [now, set];
};
