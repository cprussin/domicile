/** One use of something beyond computing, as ./uses reads it. */

/** The policy lists that name what a package uses. */
export type List = "env" | "programs" | "eval" | "globals";

/** The entry for a name built at run time. */
export const COMPUTED = "{}";

/**
 * One use, at the offset in its file where it starts. A list's `entry` is the
 * name (or `{}`); an `eval` or `globals` entry is the call or access itself,
 * its whitespace collapsed, so a formatter can't change it.
 */
export type Use =
  | { readonly key: List; readonly entry: string; readonly at: number }
  | { readonly key: "network"; readonly at: number };

/** `source` with its whitespace collapsed: an eval or global entry's text. */
export const collapsed = (source: string): string =>
  source.replace(/\s+/gu, " ").trim();
