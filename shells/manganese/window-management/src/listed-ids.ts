// The ids `domicile list-windows` prints, which `get-tree` and
// `get-workspaces` name windows by and `set-tree` reads.
//
// The desk's own ids start again at 1 each time the desktop does, so a tree
// saved before a restart would name other windows by them. The compositor
// makes these at random, one for each window it lists.

import type { BrowserWindow } from "@domicile-desktop/sdk/desktop/browser";
import type { ClientWindow } from "@domicile-desktop/sdk/desktop/windows";

import type { LayoutNode } from "./tree/node";
import { NodeKind } from "./tree/node";
import { appWindowId, browserWindowId } from "./window";
import type { Workspace } from "./workspace";

/** Each listed window's `list-windows` id, by the desk's id for it. */
export type ListedIds = ReadonlyMap<string, string>;

/**
 * The ids of `apps`, the client windows, and `pages`, the browser windows,
 * that the compositor lists now.
 */
export const listedIdsOf = (
  apps: readonly Pick<ClientWindow, "appId" | "toplevelId">[],
  pages: readonly Pick<BrowserWindow, "id" | "toplevelId">[],
): ListedIds =>
  new Map(
    [
      ...apps.map(
        ({ appId, toplevelId }) => [appWindowId(appId), toplevelId] as const,
      ),
      ...pages.map(
        ({ id, toplevelId }) => [browserWindowId(id), toplevelId] as const,
      ),
    ].flatMap(([id, listed]) => (listed === undefined ? [] : [[id, listed]])),
  );

/** The workspace with each window's id replaced by `idOf` it. */
export const withIds = (
  workspace: Workspace,
  idOf: (id: string) => string,
): Workspace => {
  const { floatFocus, floats, fullscreen, tiling } = workspace;
  return {
    ...workspace,
    floatFocus: floatFocus === undefined ? undefined : idOf(floatFocus),
    floats: floats.map((float) => ({
      ...float,
      root: nodeWithIds(float.root, idOf),
    })),
    fullscreen:
      fullscreen === undefined
        ? undefined
        : { ...fullscreen, id: idOf(fullscreen.id) },
    // It names windows too, and lasts only while the pointer is on the strip.
    heldTabs: undefined,
    tiling: {
      ...tiling,
      root:
        tiling.root === undefined ? undefined : nodeWithIds(tiling.root, idOf),
    },
  };
};

const nodeWithIds = (
  node: LayoutNode,
  idOf: (id: string) => string,
): LayoutNode =>
  node.kind === NodeKind.Window
    ? { ...node, id: idOf(node.id) }
    : {
        ...node,
        children: node.children.map((child) => nodeWithIds(child, idOf)),
      };
