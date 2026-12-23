// What the user is told of what was done to files.

import { nameOf } from "./place";

/** "notes.txt", or "3 items". */
export const subjectOf = (names: readonly string[]): string => {
  const [name] = names;
  return names.length === 1 && name !== undefined
    ? name
    : countOf(names.length);
};

export const countOf = (count: number): string =>
  count === 1 ? "1 item" : `${count} items`;

/** {@link subjectOf} what is at `paths`. */
export const subjectAt = (paths: readonly string[]): string =>
  subjectOf(paths.map(nameOf));
