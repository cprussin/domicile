import type { DrawPreview } from "@domicile-desktop/manganese-portal-dialog/useWindowPreview";
import { useCallback, useRef } from "react";

/**
 * `draw`, drawing each window once, so marks on a window stay on the picture
 * they were drawn on. A window that could not be drawn is tried again.
 */
export const useDrawnOnce = (draw: DrawPreview): DrawPreview => {
  const drawn = useRef(new Map<string, ReturnType<DrawPreview>>());
  return useCallback(
    async (window) => {
      const key = `${String(window.kind)}:${window.id}`;
      const drawing = drawn.current.get(key) ?? draw(window);
      drawn.current.set(key, drawing);
      const frame = await drawing;
      if (frame.isErr()) {
        drawn.current.delete(key);
      }
      return frame;
    },
    [draw],
  );
};
