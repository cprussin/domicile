// `set-tree`: puts a tree `get-tree` printed back on the desk.
//
// - Windows the tree names go where it says. Ones that are not open are left
//   out, as if they had closed there.
// - Windows it does not name stay on their workspace, or in the scratchpad.
// - Workspaces it does not name keep their other windows.
// - On other screens, workspaces keep their windows' places relative to the
//   screen.

import type { Float } from "./floating/float";
import { scratchpadFloatFor } from "./floating/float";
import type { ListedIds } from "./listed-ids";
import { withIds } from "./listed-ids";
import type { Rect } from "./rect";
import type { SavedTree, SavedWorkspace } from "./saved-tree";
import { readingOrder } from "./screens/reading-order";
import { inserted } from "./tree/insert";
import type { Tiling } from "./tree/tiling";
import {
  focusedIdOf,
  windowsOf,
  withCommandsOnWindow,
  withFocusOn,
} from "./tree/tiling";
import { WindowKind } from "./window";
import type { DeskScreen, WindowState } from "./window-state";
import type { Fullscreen, Workspace } from "./workspace";
import { closed, fullscreenKept, windowsOn } from "./workspace";

/**
 * `tree`, which names windows by their `list-windows` ids, by the desk's ids
 * instead. Leaves out the windows that are not open, and names them in
 * `notOpen`.
 */
export const openTree = (
  { windows }: Pick<WindowState, "windows">,
  listed: ListedIds,
  tree: SavedTree,
): { notOpen: readonly string[]; tree: SavedTree } => {
  const open = openIn(windows);
  const ids = new Map(
    [...listed].flatMap(([id, name]) => (open.has(id) ? [[name, id]] : [])),
  );
  const notOpen = windowsNamed(tree).filter((name) => !ids.has(name));
  const idOf = (name: string): string => {
    const id = ids.get(name);
    if (id === undefined) {
      throw new Error(`shell: a tree still names window ${name}, not open`);
    } else {
      return id;
    }
  };
  return {
    notOpen,
    tree: {
      ...tree,
      scratchpad: tree.scratchpad.filter((name) => ids.has(name)).map(idOf),
      workspaces: tree.workspaces.map(({ screen, workspace }) => ({
        screen,
        workspace: withIds(notOpen.reduce(closed, workspace), idOf),
      })),
    },
  };
};

/** The desk with `tree` on it, which names windows by the desk's ids. */
export const treeLoaded = (
  state: WindowState,
  tree: SavedTree,
): WindowState => {
  // A window may have closed since `openTree`.
  const open = openIn(state.windows);
  const missing = windowsNamed(tree).filter((id) => !open.has(id));
  const moved = windowsNamed(tree).filter((id) => !missing.includes(id));
  const screens = screensShowing(state.screens, tree);
  const desk = {
    focused:
      tree.focusedScreen === undefined
        ? state.focused
        : (screenInPlaceOf(screens, tree, tree.focusedScreen) ?? state.focused),
    homes: { ...state.homes, ...homesIn(screens, tree) },
    screens,
  };
  return {
    ...state,
    ...desk,
    // Its window may be tiled now, with nothing left to drag.
    draggingId: undefined,
    scratchpad: [
      ...tree.scratchpad.filter((id) => !missing.includes(id)),
      ...state.scratchpad.filter((id) => !moved.includes(id)),
    ],
    workspaces: state.workspaces.map((workspace) => {
      const left = moved.reduce(closed, workspace);
      const saved = tree.workspaces.find(
        (found) => found.workspace.name === workspace.name,
      );
      return saved === undefined
        ? left
        : withLeft(
            missing.reduce(
              closed,
              refitted(
                withPagesFullscreen(state, saved.workspace),
                boxIn(tree, saved),
                boxOn(desk, workspace.name),
              ),
            ),
            left,
          );
    }),
  };
};

/**
 * The windows that are open, by the desk's ids. One its app hid counts as not
 * open: only its app can show it.
 */
const openIn = (windows: WindowState["windows"]): ReadonlySet<string> =>
  new Set(
    windows
      .filter(
        (window) => window.kind !== WindowKind.Browser || !window.isHidden,
      )
      .map(({ id }) => id),
  );

const windowsNamed = ({
  scratchpad,
  workspaces,
}: SavedTree): readonly string[] => [
  ...workspaces.flatMap(({ workspace }) => windowsOn(workspace)),
  ...scratchpad,
];

/**
 * The workspace each screen shows. A screen the tree names shows what it did.
 * The rest take the workspaces of screens that are gone, as when monitors are
 * swapped, or else keep theirs. No two show the same one.
 */
const screensShowing = (
  screens: readonly DeskScreen[],
  tree: SavedTree,
): readonly DeskScreen[] => {
  const saved = new Map(
    tree.screens.map(({ name, workspace }) => [name, workspace]),
  );
  const gone = tree.screens
    .filter(({ name }) => !screens.some((screen) => screen.name === name))
    .map(({ workspace }) => workspace);
  const shown = readingOrder(
    screens.filter(({ name }) => !saved.has(name)),
  ).reduce(
    (placed, { current, name }) => {
      const taken = [...placed.values()];
      // One of the workspaces on screen is always free: there is one per screen.
      const free = [
        ...gone,
        current,
        ...screens.map((screen) => screen.current),
      ].find((workspace) => !taken.includes(workspace));
      if (free === undefined) {
        throw new Error(`shell: no workspace left for screen ${name}`);
      } else {
        return new Map([...placed, [name, free]]);
      }
    },
    new Map(
      [...saved].filter(([name]) =>
        screens.some((screen) => screen.name === name),
      ),
    ),
  );
  return screens.map((screen) => ({
    ...screen,
    current: shown.get(screen.name) ?? screen.current,
  }));
};

/**
 * The screen of `screens` that stands for the tree's screen `name`: the one
 * by that name, or else the one showing its workspace.
 */
const screenInPlaceOf = (
  screens: readonly DeskScreen[],
  tree: SavedTree,
  name: string,
): string | undefined => {
  const saved = tree.screens.find((screen) => screen.name === name);
  return (
    screens.find((screen) => screen.name === name) ??
    screens.find(({ current }) => current === saved?.workspace)
  )?.name;
};

/** The screen each of the tree's workspaces belongs to, where it says. */
const homesIn = (
  screens: readonly DeskScreen[],
  tree: SavedTree,
): WindowState["homes"] =>
  Object.fromEntries(
    tree.workspaces.flatMap(({ screen, workspace }) => {
      const home =
        screen === undefined
          ? undefined
          : screenInPlaceOf(screens, tree, screen);
      return home === undefined ? [] : [[workspace.name, home]];
    }),
  );

/** The box of the screen workspace `name` shows on, or else will. */
const boxOn = (
  {
    focused,
    homes,
    screens,
  }: Pick<WindowState, "focused" | "homes" | "screens">,
  name: string,
): Rect | undefined =>
  (
    screens.find(({ current }) => current === name) ??
    screens.find((screen) => screen.name === (homes[name] ?? focused))
  )?.box;

/** The box of the screen a saved workspace was on, where the tree says. */
const boxIn = (
  { screens }: SavedTree,
  { screen, workspace }: SavedWorkspace,
): Rect | undefined =>
  (
    screens.find((found) => found.workspace === workspace.name) ??
    screens.find(({ name }) => name === screen)
  )?.box;

/** The workspace with its floats moved from a screen of `from` to one of `to`. */
const refitted = (
  workspace: Workspace,
  from: Rect | undefined,
  to: Rect | undefined,
): Workspace =>
  from === undefined ||
  to === undefined ||
  isEmpty(from) ||
  isEmpty(to) ||
  (from.width === to.width && from.height === to.height)
    ? workspace
    : {
        ...workspace,
        floats: workspace.floats.map((float) => floatRefitted(float, from, to)),
      };

/** Whether a screen has no size, as before the host describes any. */
const isEmpty = ({ height, width }: Rect): boolean =>
  height === 0 || width === 0;

const floatRefitted = (float: Float, from: Rect, to: Rect): Float => {
  if (float.scratchpad) {
    return {
      ...float,
      ...scratchpadFloatFor(float.root, to),
      depth: float.depth,
    };
  } else {
    const across = spanRefitted(float.x, float.width, from.width, to.width);
    const down = spanRefitted(float.y, float.height, from.height, to.height);
    return {
      ...float,
      height: down.size,
      width: across.size,
      x: across.start,
      y: down.start,
    };
  }
};

/**
 * One axis of a float, its middle as far across `to` as it was across `from`,
 * and all of it on the screen.
 */
const spanRefitted = (
  start: number,
  length: number,
  from: number,
  to: number,
): { size: number; start: number } => {
  const size = Math.min(length, to);
  const middle = ((start + length / 2) / from) * to;
  return {
    size,
    start: Math.min(Math.max(0, Math.round(middle - size / 2)), to - size),
  };
};

/**
 * The saved workspace, with its fullscreen window's page or client as it is
 * now: a tree can't make a page fullscreen. One that was fullscreen only for
 * its page, which has left, is not.
 */
const withPagesFullscreen = (
  state: WindowState,
  workspace: Workspace,
): Workspace => {
  const { fullscreen } = workspace;
  if (fullscreen === undefined) {
    return workspace;
  } else {
    const { bare: _, byPage, ...filled } = fullscreen;
    const pageFills =
      fullscreen.up === 0 && isPageFullscreen(state, fullscreen.id);
    return { ...workspace, fullscreen: asPage(filled, byPage, pageFills) };
  }
};

const asPage = (
  filled: Fullscreen,
  byPage: true | undefined,
  pageFills: boolean,
): Fullscreen | undefined => {
  if (pageFills) {
    return { ...filled, bare: true, ...(byPage === true ? { byPage } : {}) };
  } else {
    return byPage === true ? undefined : filled;
  }
};

/** Whether window `id`'s page or client is fullscreen. */
const isPageFullscreen = (
  { workspaces }: Pick<WindowState, "workspaces">,
  id: string,
): boolean =>
  workspaces.some(
    ({ fullscreen }) => fullscreen?.id === id && fullscreen.bare === true,
  );

/**
 * The saved workspace with the windows `left` on it that the tree does not
 * name: floats under its own, and tiled ones as tabs after its focus, or as
 * they were where it tiles nothing. It keeps its focus.
 */
const withLeft = (saved: Workspace, left: Workspace): Workspace => {
  const tiling = tiledWith(saved.tiling, left.tiling);
  const isFocused =
    saved.floatFocus !== undefined || focusedIdOf(tiling) !== undefined;
  return fullscreenKept(saved, {
    ...saved,
    floatFocus: isFocused ? saved.floatFocus : left.floatFocus,
    floats: [...left.floats, ...saved.floats],
    tiling,
  });
};

const tiledWith = (saved: Tiling, left: Tiling): Tiling => {
  const focused = focusedIdOf(saved);
  const others = windowsOf(left);
  if (focused === undefined) {
    return left;
  } else if (others.length === 0) {
    return saved;
  } else {
    return withFocusOn(
      others.reduce(inserted, withCommandsOnWindow(saved)),
      focused,
    );
  }
};
