import type { Rect } from "./rect";
import type { DrawnWindow } from "./useWindowMotion";
import { browserIdOf, WindowKind } from "./window";
import { isMoving } from "./window-motion";

/** A window on screen, which an agent can hold or the user take. */
export type HoldableWindow = {
  /**
   * The id seats name it by: its client's app id, or the engine's id for a
   * browser window.
   */
  appId: string;
  /** Its `z-index`. */
  depth: number;
  /** Its title bar and contents. */
  frame: Rect;
  /** Its window id, which the shell names it by. */
  id: string;
};

/**
 * The windows a ring, an agent's pointer or a banner can be drawn
 * over: on screen, shown rather than behind a tab, and at rest, so nothing
 * trails a window as it moves. A client window goes by its app id and a
 * browser window by the engine's id for it, which are what seats name.
 */
export const holdableWindows = (
  drawn: readonly DrawnWindow[],
): readonly HoldableWindow[] =>
  drawn.flatMap(({ motion, placement, window }) => {
    if (placement?.surface === undefined || isMoving(motion)) {
      return [];
    }
    const appId =
      window.kind === WindowKind.App ? window.appId : browserIdOf(window.id);
    return appId === undefined
      ? []
      : [
          {
            appId,
            depth: placement.depth,
            frame: placement.frame,
            id: window.id,
          },
        ];
  });
