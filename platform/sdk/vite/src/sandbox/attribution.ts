// What the build tells the page about its own code: which package wrote each
// stretch of the bundle, and what that package may use. See
// docs/architecture/RUNTIME-SANDBOX.md#the-shell-page.

/** What one package's code in a bundle may use while it runs. */
export type Unit = {
  /** `name@version`, with the file after it where its grants name files. */
  readonly name: string;
  /** Whether it is a dependency, whose code no review read. */
  readonly dependency: boolean;
  /**
   * Whether its project lists no policy, as a user's own config: it is the
   * user's code, and may use anything.
   */
  readonly unlimited: boolean;
  /** Whether it is React's DOM renderer, which makes others' elements. */
  readonly renderer: boolean;
  /** Each program it may start, `{}` for any. */
  readonly programs: readonly string[];
  readonly network: boolean;
  /** Each address it may fetch, as its policy writes it. */
  readonly endpoints: readonly string[];
};

/**
 * Where each unit's code is in one file of the bundle: triples of a line, a
 * column and the index of the unit whose code starts there, in order. Lines
 * and columns count from 1, as the engine's call sites do.
 */
export type Stretches = readonly number[];

/** The unit index of the sandbox's own code, which runs as its caller. */
export const SANDBOX_UNIT = -1;

/** The unit index of code no package owns, which may use nothing. */
export const NO_UNIT = -2;

/** All the page needs to know who runs. */
export type Attribution = {
  readonly units: readonly Unit[];
  /** Each file of the bundle, by its path beside the entry's. */
  readonly files: Readonly<Record<string, Stretches>>;
  /**
   * The index of each CommonJS module's unit, by the bundler's name for it
   * without its query, which the package that imports it chose.
   */
  readonly commonJs: Readonly<Record<string, number>>;
};

/** The module `id`, or the bundler's name for it, without its query. */
export const fileOf = (id: string): string => id.replace(/\?.*$/u, "");

/** The index of the unit whose code is at `line` and `column`. */
export const unitAt = (
  stretches: Stretches,
  line: number,
  column: number,
): number => {
  let low = 0;
  let high = stretches.length / 3 - 1;
  let found = NO_UNIT;
  while (low <= high) {
    const middle = Math.floor((low + high) / 2);
    const atLine = stretches[middle * 3] ?? 0;
    const atColumn = stretches[middle * 3 + 1] ?? 0;
    if (atLine < line || (atLine === line && atColumn <= column)) {
      found = stretches[middle * 3 + 2] ?? NO_UNIT;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  return found;
};
