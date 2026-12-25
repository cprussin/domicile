// Whose code is running: the unit of the innermost frame on the stack that
// is a package's.

import type { Attribution, Unit } from "../attribution";
import { NO_UNIT, SANDBOX_UNIT, unitAt } from "../attribution";
import { EngineError } from "./host-window";

/** What a call site says of itself: V8's `CallSite`, the parts read here. */
export type Site = {
  readonly getColumnNumber: () => number | null;
  readonly getFileName: () => string | null | undefined;
  readonly getLineNumber: () => number | null;
  readonly isAsync: () => boolean;
};

/**
 * Code no unit owns, which may use nothing: another file's, or the engine's
 * own, calling a function it was handed.
 */
const NOBODY: Unit = {
  dependency: true,
  endpoints: [],
  name: "code no package owns",
  network: false,
  programs: [],
  renderer: false,
  unlimited: false,
};

/**
 * The unit running: the innermost on the stack, or one that may use nothing
 * when none is, as when a promise calls a function it was handed.
 *
 * - A frame that only awaits what runs isn't running.
 * - The language's own functions name no file, and run as their caller.
 * - The sandbox's frames run as their caller.
 * - Any other file's code, such as a second copy of the bundle loaded by
 *   another address, is nobody's.
 */
export const runningUnit = (
  sites: readonly Site[],
  attribution: Attribution,
  base: string,
): Unit => {
  for (const site of sites) {
    const index = indexAt(site, attribution, base);
    if (index !== undefined && index !== SANDBOX_UNIT) {
      return attribution.units[index] ?? NOBODY;
    }
  }
  return NOBODY;
};

/** The index of the unit whose code `site` runs, if it is a file's. */
const indexAt = (
  site: Site,
  { files }: Attribution,
  base: string,
): number | undefined => {
  const file = site.isAsync() ? undefined : site.getFileName();
  if (file === undefined || file === null) {
    return undefined;
  } else {
    const name = file.startsWith(base) ? file.slice(base.length) : "";
    const stretches = Object.hasOwn(files, name) ? files[name] : undefined;
    return stretches === undefined
      ? NO_UNIT
      : unitAt(
          stretches,
          site.getLineNumber() ?? 0,
          site.getColumnNumber() ?? 0,
        );
  }
};

/**
 * The unit whose own code calls the sandbox: the innermost frame past the
 * sandbox's. Nobody's where that is the language's (`Reflect.set`), which any
 * package may have handed the one below it to call.
 */
export const callingUnit = (
  sites: readonly Site[],
  attribution: Attribution,
  base: string,
): Unit => {
  const at = sites.findIndex(
    (site) => indexAt(site, attribution, base) !== SANDBOX_UNIT,
  );
  return at === -1
    ? NOBODY
    : runningUnit(sites.slice(at, at + 1), attribution, base);
};

/**
 * How many frames are read: the sandbox's, then native ones over the caller's.
 * A stack with more native ones than that is nobody's.
 */
const DEPTH = 24;

/** The call sites on the stack now, innermost first. */
export const sitesOnStack = (): readonly Site[] => {
  const { prepareStackTrace, stackTraceLimit } = EngineError;
  let sites: readonly Site[] = [];
  EngineError.stackTraceLimit = DEPTH;
  EngineError.prepareStackTrace = (_error, found) => {
    sites = found;
    return "";
  };
  try {
    // Read, as the engine makes a stack only once it's asked for.
    void new EngineError("the stack").stack;
  } finally {
    EngineError.prepareStackTrace = prepareStackTrace;
    EngineError.stackTraceLimit = stackTraceLimit;
  }
  return sites;
};
