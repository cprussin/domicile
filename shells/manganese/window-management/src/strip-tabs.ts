// The other tabs a tab's menu offers to split it with. See `TabMenu.tsx`.

import type { DrawnWindow } from "./useWindowMotion";
import type { ShellWindow } from "./window";
import { isLeaving } from "./window-motion";

/**
 * The other windows with a tab of their own in window `id`'s strip, in the
 * strip's order. A nested group's tab, and the windows in it, are left out.
 */
export const tabsBeside = (
  drawn: readonly Pick<DrawnWindow, "motion" | "placement" | "window">[],
  id: string,
): readonly ShellWindow[] => {
  const node = drawn.find(({ window }) => window.id === id)?.placement?.strip
    ?.group.node;
  return node === undefined
    ? []
    : drawn
        .flatMap(({ motion, placement, window }) => {
          const strip = placement?.strip;
          return strip === undefined ||
            window.id === id ||
            isLeaving(motion) ||
            strip.group.node.id !== node.id ||
            strip.group.node.up !== node.up
            ? []
            : [{ at: strip.at, window }];
        })
        .toSorted((one, other) => one.at - other.at)
        .map(({ window }) => window);
};
