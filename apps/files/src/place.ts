// Where the app can be, and the trail Back and Forward walk.

import { pathIn } from "@domicile-desktop/sdk-component-library/path-in";

export enum PlaceKind {
  Folder,
  Recent,
  Trash,
}

export const Place = {
  /** The folder at `path`. */
  Folder: (path: string) => ({ kind: PlaceKind.Folder as const, path }),
  /** The files changed last in the user's folders. */
  Recent: () => ({ kind: PlaceKind.Recent as const }),
  /** The trash of every drive. */
  Trash: () => ({ kind: PlaceKind.Trash as const }),
};

export type Place = ReturnType<(typeof Place)[keyof typeof Place]>;

/** The folder `place` is, if it is one. */
export const folderOf = (place: Place): string | undefined =>
  place.kind === PlaceKind.Folder ? place.path : undefined;

export const samePlace = (one: Place, other: Place): boolean =>
  one.kind === other.kind && folderOf(one) === folderOf(other);

/** The folder `path` is in, or `undefined` for the root. */
export const parentOf = (path: string): string | undefined =>
  path === "/" ? undefined : path.slice(0, Math.max(path.lastIndexOf("/"), 1));

/** The last part of `path`. */
export const nameOf = (path: string): string =>
  path.slice(path.lastIndexOf("/") + 1);

/** A folder on the way to another. */
export type Crumb = { name: string; path: string };

/** Whether `path` is `folder`, or in it. */
export const isWithin = (path: string, folder: string): boolean =>
  path === folder || path.startsWith(folder === "/" ? "/" : `${folder}/`);

const COMPUTER: Crumb = { name: "Computer", path: "/" };

/** The nearest of `roots` that `path` is in, or else the computer's own. */
export const rootOf = (path: string, roots: readonly Crumb[]): Crumb =>
  roots
    .filter((root) => isWithin(path, root.path))
    .toSorted((one, other) => other.path.length - one.path.length)[0] ??
  COMPUTER;

/** The folders from the nearest of `roots` down to `path`. */
export const crumbsOf = (
  path: string,
  roots: readonly Crumb[],
): readonly Crumb[] => {
  const root = rootOf(path, roots);
  return path
    .slice(root.path.length)
    .split("/")
    .filter((name) => name !== "")
    .reduce<readonly Crumb[]>(
      (crumbs, name) => [
        ...crumbs,
        { name, path: pathIn(crumbs.at(-1)?.path ?? root.path, name) },
      ],
      [root],
    );
};

/** What the folder at `path` is called, such as "Home". */
export const folderNameOf = (path: string, roots: readonly Crumb[]): string =>
  crumbsOf(path, roots).at(-1)?.name ?? nameOf(path);

/** The place shown, and those before and after it. */
export type Trail = {
  readonly at: Place;
  readonly behind: readonly Place[];
  readonly ahead: readonly Place[];
};

export const trailFrom = (at: Place): Trail => ({ ahead: [], at, behind: [] });

/** `trail` gone on to `place`. */
export const visited = (trail: Trail, place: Place): Trail =>
  samePlace(trail.at, place)
    ? trail
    : { ahead: [], at: place, behind: [...trail.behind, trail.at] };

/** `trail` one step back (-1) or forward (1), if it goes there. */
export const stepped = (trail: Trail, by: -1 | 1): Trail => {
  const at = by === -1 ? trail.behind.at(-1) : trail.ahead[0];
  if (at === undefined) {
    return trail;
  } else {
    return by === -1
      ? {
          ahead: [trail.at, ...trail.ahead],
          at,
          behind: trail.behind.slice(0, -1),
        }
      : {
          ahead: trail.ahead.slice(1),
          at,
          behind: [...trail.behind, trail.at],
        };
  }
};

/** Which ways `trail` can step. */
export const steps = (trail: Trail): { back: boolean; forward: boolean } => ({
  back: trail.behind.length > 0,
  forward: trail.ahead.length > 0,
});
