// Taking apart a group that is a tab, so its windows are tabs beside it again:
// a tab menu's "Separate into tabs". See `TabMenu.tsx`.

import type { Container, LayoutNode } from "./node";
import { LayoutNode as Node, NodeKind, showsOneChild, windowsIn } from "./node";
import type { NodeRef } from "./path";
import { nodeAt, pathToRef, replacedAt } from "./path";
import type { Tiling } from "./tiling";
import { focusedChildIn, focusedWindowIn, withFocusOn } from "./tiling";

/**
 * The tiling with the group `ref` names replaced in its strip by its tabs, in
 * the order shown: a split's sides give up their own strips. Focus and the
 * strip's open window stay.
 *
 * Unchanged unless `ref` names a group that is a tab. Throws if its window is
 * not tiled here.
 */
export const separated = (tiling: Tiling, ref: NodeRef): Tiling => {
  const { root } = tiling;
  if (root === undefined) {
    throw new Error("layout tree: nothing is tiled to separate");
  } else {
    const path = pathToRef(root, ref);
    const around = path.slice(0, -1);
    const at = path.at(-1);
    const group = nodeAt(root, path);
    const strip = nodeAt(root, around);
    return at === undefined ||
      group.kind !== NodeKind.Container ||
      strip.kind !== NodeKind.Container ||
      !showsOneChild(strip.layout)
      ? tiling
      : withFocusOn(
          {
            ...tiling,
            root: replacedAt(root, around, () => spread(strip, at, group)),
          },
          focusedWindowIn(root),
        );
  }
};

/** `strip` with `group`, its child at `at`, replaced by the group's tabs. */
const spread = (strip: Container, at: number, group: Container): Container => {
  const shown = focusedWindowIn(focusedChildIn(strip));
  const tabs = strip.children.flatMap((child, index) =>
    index === at ? tabsIn(group) : [child],
  );
  return Node.Container(
    strip.layout,
    tabs,
    tabs.findIndex((tab) => windowsIn(tab).includes(shown)),
  );
};

/** What `group` shows as tabs, its own or those of a split's sides. */
const tabsIn = (group: Container): readonly LayoutNode[] =>
  showsOneChild(group.layout)
    ? group.children
    : group.children.flatMap((side) =>
        side.kind === NodeKind.Container && showsOneChild(side.layout)
          ? side.children
          : [side],
      );
