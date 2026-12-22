import { useEffect, useRef } from "react";

/** How long a leaving ring or banner may take before it goes regardless. */
const LEAVE_MS = 1000;

/**
 * Calls `onLeft` once `leaving` has lasted {@link LEAVE_MS}, in case its
 * transition never ends, such as on a window that stopped being drawn.
 */
export const useLeftAnyway = (leaving: boolean, onLeft: () => void): void => {
  const latest = useRef(onLeft);
  latest.current = onLeft;
  useEffect(() => {
    if (!leaving) {
      return undefined;
    }
    const timer = setTimeout(() => {
      latest.current();
    }, LEAVE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [leaving]);
};
