// Reads the JSON `get-tree` prints back into workspaces, for `set-tree`.
//
// A tree may have been saved by an earlier session or edited by hand, so this
// refuses one the window manager could not lay out, such as one with a window
// in two places. Whether its windows are open is `load-tree.ts`'s to handle.
// Windows go by their `list-windows` ids; see `listed-ids.ts`.
//
// `get-tree` prints the numbers of `Layout` and `NodeKind`, so changing them
// breaks saved trees.

import type { Result } from "@cprussin/option-result";
import { Err, Ok } from "@cprussin/option-result";
import { z } from "zod";

import type { Rect } from "./rect";
import type { LayoutNode } from "./tree/node";
import { Layout, NodeKind } from "./tree/node";
import { pathTo } from "./tree/path";
import type { Tiling } from "./tree/tiling";
import { focusChainOf, focusedWindowIn } from "./tree/tiling";
import { WORKSPACES } from "./window-state";
import type { Workspace } from "./workspace";
import { floatOn, reached, windowsOn } from "./workspace";

/** A tree `set-tree` was given. Its windows need not be open. */
export type SavedTree = {
  /** The screen with the keyboard, one of `screens`, or `undefined` for none. */
  focusedScreen: string | undefined;
  /** The hidden scratchpad windows, next to show first. */
  scratchpad: readonly string[];
  screens: readonly SavedScreen[];
  workspaces: readonly SavedWorkspace[];
};

/** A screen of the desk the tree was read from, and the workspace it showed. */
export type SavedScreen = { box: Rect; name: string; workspace: string };

/** A workspace, and the screen it belonged to where the tree says. */
export type SavedWorkspace = {
  screen: string | undefined;
  workspace: Workspace;
};

/** Parse `json`, or say why it is no tree to load. */
export const parseSavedTree = (json: string): Result<SavedTree, string> => {
  const { data, error } = jsonSchema.pipe(treeSchema).safeParse(json);
  return error === undefined ? Ok(data) : Err(z.prettifyError(error));
};

const jsonSchema = z.string().transform((json, context): unknown => {
  try {
    return JSON.parse(json);
  } catch (error) {
    context.addIssue(String(error));
    return z.NEVER;
  }
});

/** How far a container's fractions may sum from 1, for rounded ones. */
const ROUNDING = 0.001;

const windowSchema = z.object({
  focusedAt: z.number().int().nonnegative(),
  id: z.string(),
  kind: z.literal(NodeKind.Window),
});

const containerSchema = z
  .object({
    // A getter, since the schema holds itself.
    get children(): z.ZodType<readonly LayoutNode[]> {
      return z.array(nodeSchema).min(1);
    },
    focused: z.number().int().nonnegative(),
    fractions: z.array(z.number().positive()),
    kind: z.literal(NodeKind.Container),
    layout: z.enum(Layout),
  })
  .superRefine(({ children, focused, fractions }, context) => {
    if (focused >= children.length) {
      context.addIssue(
        `a container of ${String(children.length)} has no child ${String(focused)}`,
      );
    }
    const total = fractions.reduce((sum, fraction) => sum + fraction, 0);
    if (
      fractions.length !== children.length ||
      Math.abs(total - 1) > ROUNDING
    ) {
      context.addIssue("a container has one fraction per child, summing to 1");
    }
  });

const nodeSchema: z.ZodType<LayoutNode> = z.discriminatedUnion("kind", [
  windowSchema,
  containerSchema,
]);

const depthSchema = z.number().int().nonnegative();

const tilingSchema = z
  .object({ depth: depthSchema, root: nodeSchema.optional() })
  .transform(
    ({ depth, root }): Tiling => ({
      depth: root === undefined ? 0 : depthIn(root, depth),
      root,
    }),
  );

const floatSchema = z
  .object({
    bare: z.boolean(),
    depth: depthSchema,
    height: z.number().positive(),
    overFullscreen: z.literal(true).exactOptional(),
    root: nodeSchema,
    scratchpad: z.boolean(),
    width: z.number().positive(),
    x: z.number(),
    y: z.number(),
  })
  .transform((float) => ({
    ...float,
    depth: depthIn(float.root, float.depth),
  }));

/** `depth`, no further down than `root`'s focused window. */
const depthIn = (root: LayoutNode, depth: number): number =>
  Math.min(depth, focusChainOf(root).length);

const fullscreenSchema = z.object({
  bare: z.literal(true).exactOptional(),
  byPage: z.literal(true).exactOptional(),
  global: z.boolean(),
  id: z.string(),
  up: z.number().int().nonnegative(),
});

const workspaceNameSchema = z.enum(WORKSPACES);

const workspaceSchema = z
  .object({
    floats: z.array(floatSchema),
    focused_window: z.string().nullable(),
    fullscreen: fullscreenSchema.nullable(),
    name: workspaceNameSchema,
    screen: z.string().nullish(),
    tiling: tilingSchema,
  })
  .transform((saved, context): SavedWorkspace => {
    const workspace: Workspace = {
      floatFocus: undefined,
      floats: saved.floats,
      fullscreen: undefined,
      heldTabs: undefined,
      name: saved.name,
      tiling: saved.tiling,
    };
    const { focused_window: focus, fullscreen } = saved;
    const wrong = [
      focus === null ? undefined : wrongRef(workspace, focus, 0),
      fullscreen === null
        ? undefined
        : wrongRef(workspace, fullscreen.id, fullscreen.up),
    ].find((why) => why !== undefined);
    if (wrong === undefined) {
      return {
        screen: saved.screen ?? undefined,
        workspace: {
          ...(focus === null ? workspace : focusedAt(workspace, focus)),
          fullscreen: fullscreen ?? undefined,
        },
      };
    } else {
      context.addIssue(wrong);
      return z.NEVER;
    }
  });

/** Why no node is `up` levels above window `id`, or `undefined` for one. */
const wrongRef = (
  workspace: Workspace,
  id: string,
  up: number,
): string | undefined => {
  const root = floatOn(workspace, id)?.root ?? workspace.tiling.root;
  const path = root === undefined ? undefined : pathTo(root, id);
  if (path === undefined) {
    return `workspace ${workspace.name} holds no window ${id}`;
  } else if (path.length < up) {
    return `workspace ${workspace.name} has no container ${String(up)} above ${id}`;
  } else {
    return undefined;
  }
};

/**
 * The workspace with the keyboard in window `id`. A float whose own focus is
 * already there keeps its place in the stack and any `focus parent` selection.
 */
const focusedAt = (workspace: Workspace, id: string): Workspace => {
  const float = floatOn(workspace, id);
  return float !== undefined && focusedWindowIn(float.root) === id
    ? { ...workspace, floatFocus: id }
    : reached(workspace, id);
};

const boxSchema = z.object({
  height: z.number().nonnegative(),
  width: z.number().nonnegative(),
  x: z.number(),
  y: z.number(),
});

const treeSchema = z
  .object({
    focused_screen: z.string().optional(),
    scratchpad: z.array(z.string()).default([]),
    screens: z
      .array(
        z.object({
          box: boxSchema,
          name: z.string(),
          workspace: workspaceNameSchema,
        }),
      )
      .default([]),
    workspaces: z.array(workspaceSchema),
  })
  .transform(
    ({ focused_screen, ...tree }): SavedTree => ({
      ...tree,
      focusedScreen: focused_screen,
    }),
  )
  .superRefine((tree, context) => {
    const { focusedScreen, scratchpad, screens, workspaces } = tree;
    const names = screens.map(({ name }) => name);
    const windows = [
      ...workspaces.flatMap(({ workspace }) => windowsOn(workspace)),
      ...scratchpad,
    ];
    for (const issue of [
      ...repeated(workspaces.map(({ workspace }) => workspace.name)).map(
        (name) => `the tree names workspace ${name} twice`,
      ),
      ...repeated(windows).map((id) => `the tree names window ${id} twice`),
      ...repeated(names).map((name) => `the tree names screen ${name} twice`),
      ...repeated(screens.map(({ workspace }) => workspace)).map(
        (name) => `the tree shows workspace ${name} twice`,
      ),
      ...(focusedScreen === undefined || names.includes(focusedScreen)
        ? []
        : [`the tree lists no screen ${focusedScreen}`]),
    ]) {
      context.addIssue(issue);
    }
  });

/** The values `values` holds more than once. */
const repeated = (values: readonly string[]): readonly string[] => [
  ...new Set(values.filter((value, at) => values.indexOf(value) !== at)),
];
