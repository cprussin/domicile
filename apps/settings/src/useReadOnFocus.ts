import { useEffect } from "react";

/**
 * Calls `read` now, and each time the window gains focus: what the engine
 * keeps can change in another window, and the host doesn't say when. `read`
 * must be stable.
 */
export const useReadOnFocus = (read: () => void) => {
  useEffect(() => {
    read();
    // Called on, never handed on, so the event and its window stay here.
    const focused = () => {
      read();
    };
    window.addEventListener("focus", focused);
    return () => {
      window.removeEventListener("focus", focused);
    };
  }, [read]);
};
