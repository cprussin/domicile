// Windows kept on screen while their exit animation plays: closed ones, and
// open ones sent off the screen.
//
// A window leaves the screen in one reduction, so nothing remains to animate.
// This module keeps a snapshot of it until the animation ends. It lives
// outside `window-state.ts` because a closing window is no longer part of the
// desktop.

import type { Placement } from "./placement";
import { leaving } from "./placement";
import type { Rect } from "./rect";
import { spanning } from "./rect";
import type { Shown } from "./shown";
import type { ShellWindow } from "./window";

/** A window leaving the screen, with what is needed to keep drawing it. */
export type Leaving = {
  /**
   * Whether it had keyboard focus.
   *
   * Frozen at close, since focus moves on at once and the bar would otherwise
   * change color mid-animation.
   */
  focused: boolean;
  /**
   * Its last placement, raised to {@link leaving}.
   *
   * Raised so the neighbors easing into its space do not cover it before it
   * has gone.
   */
  placement: Placement;
  window: ShellWindow;
};

/** A closed window, with what is needed to keep drawing it. */
export type Closing = Leaving & {
  /**
   * The windows ahead of it in the window list as it closed.
   *
   * Keeps it in place while it leaves: moving a `<webview>` in the document is
   * slow and can reload its page, which would blank the window during the
   * animation.
   */
  ahead: ReadonlySet<string>;
};

/**
 * The windows in `before` that have since closed, with their last placement.
 *
 * Skips windows that were not on screen, such as those on another workspace or
 * behind a tab: they have no rectangle to animate in.
 */
export const departed = (
  before: Shown,
  windows: readonly ShellWindow[],
): readonly Closing[] =>
  before.windows.flatMap((window, at) => {
    const placement = before.placements.find(({ id }) => id === window.id);
    return windows.some((open) => open.id === window.id) ||
      placement === undefined
      ? []
      : [
          {
            ...closingFrom(before, window, placement),
            ahead: new Set(before.windows.slice(0, at).map(({ id }) => id)),
          },
        ];
  });

/**
 * The windows `before` showed that `shut` names: open, but shown as closed.
 * They leave as closed windows do.
 */
export const shutAway = (
  before: Shown,
  shut: ReadonlySet<string>,
): readonly Leaving[] =>
  before.placements.flatMap((placement) => {
    const window = before.windows.find(({ id }) => id === placement.id);
    return window === undefined || !shut.has(window.id)
      ? []
      : [closingFrom(before, window, placement)];
  });

/** A window leaving `before` as a closed window does. */
const closingFrom = (
  before: Shown,
  window: ShellWindow,
  placement: Placement,
): Leaving =>
  leavingFrom(
    before,
    window,
    placement,
    // A closing tab turns about itself as it collapses along its strip.
    movesAsTab(placement) ? placement.bar : placement.frame,
  );

/**
 * The windows `before` showed that are still open but that no screen in
 * `desk` shows: sent to the scratchpad or to an unseen workspace.
 *
 * Skips them when the screen switched workspace from `before` to `now`: they
 * slide off with the workspace instead. Skips those a tab switch hid inside a
 * group still on `now`, as a hidden tab is.
 *
 * One window or group is sent at a time, so every part scales about the
 * middle of everything sent, and a group leaves as one.
 */
export const sentAway = (
  before: Shown,
  now: Shown,
  desk: readonly Shown[],
): readonly Leaving[] => {
  const sent =
    before.current === now.current
      ? before.placements.flatMap((placement) => {
          const window = now.windows.find(({ id }) => id === placement.id);
          return window === undefined ||
            placedOn(desk, placement.id) ||
            inStripOn(now, placement.id)
            ? []
            : [{ placement, window }];
        })
      : [];
  const frames = sent.map(({ placement }) => placement.frame);
  return sent.map(({ placement, window }) =>
    leavingFrom(before, window, placement, frames.reduce(spanning)),
  );
};

/** Whether a screen in `desk` shows the window `id`. */
export const placedOn = (desk: readonly Shown[], id: string): boolean =>
  desk.some(({ placements }) => placements.some((placed) => placed.id === id));

/** Whether a tab strip `shown` draws holds the window `id`. */
const inStripOn = ({ placements, tabs }: Shown, id: string): boolean =>
  [
    ...placements.flatMap(({ strip }) => (strip === undefined ? [] : [strip])),
    ...tabs.map(({ strip }) => strip),
  ].some(({ group }) => group.windows.includes(id));

/**
 * Whether a window opens and closes along its tab strip. A group's only tab
 * opens and closes with its group, as a window does.
 */
export const movesAsTab = ({ soleTab, tabbed }: Placement): boolean =>
  tabbed !== undefined && !soleTab;

/**
 * The open windows with the closing ones, in the order they closed, put back
 * in their places.
 *
 * Undoes the closes from the last to the first, so each goes back into the
 * list it left. A place is after the windows ahead of it and not an index,
 * which would be off once a window that closed later has finished leaving.
 */
export const withClosing = (
  windows: readonly ShellWindow[],
  closing: readonly Closing[],
): readonly ShellWindow[] =>
  closing.reduceRight<readonly ShellWindow[]>((drawn, { ahead, window }) => {
    const at = drawn.findLastIndex(({ id }) => ahead.has(id)) + 1;
    return [...drawn.slice(0, at), window, ...drawn.slice(at)];
  }, windows);

/**
 * The snapshot of `window`, last drawn at `placement`, as it leaves, scaling
 * about the middle of `frame`.
 */
const leavingFrom = (
  before: Shown,
  window: ShellWindow,
  placement: Placement,
  frame: Rect,
): Leaving => ({
  focused: before.activeId === window.id,
  placement: {
    ...placement,
    // A hidden tab's contents, once raised, would cover the shown tab's
    // window.
    behind: undefined,
    depth: leaving(placement.depth),
    frame,
  },
  window,
});
