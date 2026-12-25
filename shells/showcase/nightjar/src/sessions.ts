// The desk's sessions: numbered layouts of windows, one on each screen.

import type { Box } from "@domicile-desktop/sdk/desktop/windows";
import type { OpenWindow } from "@domicile-desktop/showcase-kit/open-window";

import type { Split, Tree } from "./layout";
import { panesOf, withoutPane, withPane } from "./layout";

/** The pane the desk draws itself: what its windows use. */
export const TOP = "top";

export type Sessions = {
  /** Each session's panes, none for one with nothing in it. */
  trees: ReadonlyMap<number, Tree>;
  /** The session each dialog floats over. */
  floating: ReadonlyMap<string, number>;
  /** The session on each screen that has been given one. */
  shown: ReadonlyMap<string, number>;
  /** The sessions whose active pane covers the others. */
  zoomed: ReadonlySet<number>;
  /** The windows that cover their whole screen. */
  fullscreen: ReadonlySet<string>;
  /** How the next window splits its neighbor, if the user said. */
  split: Split | undefined;
};

export const NO_SESSIONS: Sessions = {
  floating: new Map(),
  fullscreen: new Set(),
  shown: new Map(),
  split: undefined,
  trees: new Map(),
  zoomed: new Set(),
};

/** The session window `id` is in. */
export const sessionOf = (
  { floating, trees }: Sessions,
  id: string,
): number | undefined =>
  floating.get(id) ??
  [...trees].find(([, tree]) => panesOf(tree).includes(id))?.[0];

/** The session on `screen`, one of `screens`. */
export const shownOn = (
  { shown }: Sessions,
  screen: string,
  screens: readonly string[],
): number => {
  const given = shown.get(screen);
  if (given === undefined) {
    // The screens without one take the first numbers no other has.
    const taken = new Set(screens.map((name) => shown.get(name)));
    const free = Array.from(
      { length: 2 * screens.length },
      (_, index) => index + 1,
    ).filter((session) => !taken.has(session));
    const waiting = screens.filter((name) => !shown.has(name));
    return free[waiting.indexOf(screen)] ?? 1;
  } else {
    return given;
  }
};

type Place = {
  /** The screen a new window opens on, and its room in cells. */
  screen: string;
  area: Box;
  /** The pane it splits. */
  beside: string | undefined;
};

type Listed = Pick<OpenWindow, "dialog" | "id" | "opener">;

/** `sessions` with `windows` in them and no others. */
export const withWindows = (
  sessions: Sessions,
  windows: readonly Listed[],
  { area, beside, screen }: Place,
): Sessions => {
  const held = [
    ...[...sessions.trees.values()].flatMap(panesOf),
    ...sessions.floating.keys(),
  ].filter((id) => id !== TOP);
  const closed = held.filter((id) => !windows.some((each) => each.id === id));
  const opened = windows.filter(({ id }) => !held.includes(id));
  if (closed.length === 0 && opened.length === 0) {
    return sessions;
  } else {
    const here = sessions.shown.get(screen) ?? 1;
    const kept = closed.reduce(without, sessions);
    return opened.reduce<Sessions>((all, { dialog, id, opener }) => {
      const over = opener === undefined ? undefined : sessionOf(all, opener);
      return dialog
        ? { ...all, floating: new Map([...all.floating, [id, over ?? here]]) }
        : {
            ...all,
            split: undefined,
            trees: new Map([
              ...all.trees,
              [
                here,
                withPane(all.trees.get(here), beside, id, all.split, area),
              ],
            ]),
            zoomed: new Set([...all.zoomed].filter((each) => each !== here)),
          };
    }, kept);
  }
};

const without = (sessions: Sessions, id: string): Sessions => ({
  ...sessions,
  floating: new Map([...sessions.floating].filter(([each]) => each !== id)),
  fullscreen: new Set([...sessions.fullscreen].filter((each) => each !== id)),
  trees: new Map(
    [...sessions.trees].flatMap(([session, tree]) => {
      const left = withoutPane(tree, id);
      return left === undefined ? [] : [[session, left] as const];
    }),
  ),
});

/** `sessions` with `session` on `screen`, traded with a screen that has it. */
export const switchedTo = (
  sessions: Sessions,
  screen: string,
  session: number,
): Sessions => {
  const was = sessions.shown.get(screen) ?? 1;
  return {
    ...sessions,
    shown: new Map([
      ...[...sessions.shown].map(
        ([name, shown]) => [name, shown === session ? was : shown] as const,
      ),
      [screen, session],
    ]),
  };
};

export const movedTo = (
  sessions: Sessions,
  id: string,
  session: number,
  area: Box,
): Sessions => {
  const left = without(sessions, id);
  return sessions.floating.has(id)
    ? { ...left, floating: new Map([...left.floating, [id, session]]) }
    : {
        ...left,
        trees: new Map([
          ...left.trees,
          [
            session,
            withPane(left.trees.get(session), undefined, id, undefined, area),
          ],
        ]),
      };
};

/** `sessions` with the desk's own pane open in `session`, or closed. */
export const withTop = (
  sessions: Sessions,
  session: number,
  beside: string | undefined,
  area: Box,
): Sessions =>
  sessionOf(sessions, TOP) === session
    ? without(sessions, TOP)
    : {
        ...without(sessions, TOP),
        split: undefined,
        trees: new Map([
          ...without(sessions, TOP).trees,
          [
            session,
            withPane(
              without(sessions, TOP).trees.get(session),
              beside,
              TOP,
              sessions.split,
              area,
            ),
          ],
        ]),
      };

export const splitNext = (sessions: Sessions, split: Split): Sessions => ({
  ...sessions,
  split,
});

/** `sessions` with session `session`'s panes changed. */
export const relaid = (
  sessions: Sessions,
  session: number,
  change: (tree: Tree | undefined) => Tree | undefined,
): Sessions => {
  const tree = change(sessions.trees.get(session));
  return {
    ...sessions,
    trees: new Map([
      ...[...sessions.trees].filter(([each]) => each !== session),
      ...(tree === undefined ? [] : [[session, tree] as const]),
    ]),
  };
};

/** `set` with `value` in it as `now` says, or the other way. */
export const flipped = <T>(
  set: ReadonlySet<T>,
  value: T,
  now = !set.has(value),
): ReadonlySet<T> =>
  new Set([
    ...[...set].filter((each) => each !== value),
    ...(now ? [value] : []),
  ]);
