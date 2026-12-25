// A drag from a press until the release, wherever the pointer goes.

/** Where the button went down. */
export type Press = { pointerId: number; x: number; y: number };

type Drag = {
  /** How far the pointer is from the press now. */
  onMove: (dx: number, dy: number) => void;
  /** The button came up, or the press was lost. */
  onEnd: () => void;
};

/** A press that goes no further than this is a click. */
const CLICK_PX = 3;

/**
 * Follows `press` once it moves, over windows too: while the page has captured
 * the pointer, no `<app>` or `<webview>` gets it.
 */
export const dragFrom = (press: Press, { onEnd, onMove }: Drag): void => {
  const root = document.documentElement;
  const stop = new AbortController();
  const { signal } = stop;
  let dragging = false;
  const moved = (event: PointerEvent) => {
    if (event.pointerId === press.pointerId) {
      const dx = event.clientX - press.x;
      const dy = event.clientY - press.y;
      if (!dragging && Math.hypot(dx, dy) > CLICK_PX) {
        dragging = true;
        root.setPointerCapture(press.pointerId);
      }
      if (dragging) {
        onMove(dx, dy);
      }
    }
  };
  const ended = (event: PointerEvent) => {
    if (event.pointerId === press.pointerId) {
      stop.abort();
      onEnd();
    }
  };
  root.addEventListener("pointermove", moved, { signal });
  root.addEventListener("pointerup", ended, { signal });
  root.addEventListener("pointercancel", ended, { signal });
};

/** The press `event` is. */
export const pressOf = (
  event: Pick<PointerEvent, "clientX" | "clientY" | "pointerId">,
): Press => ({
  pointerId: event.pointerId,
  x: event.clientX,
  y: event.clientY,
});
