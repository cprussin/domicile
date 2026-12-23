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
  { files, units }: Attribution,
  base: string,
): Unit => {
  for (const site of sites) {
    const file = site.isAsync() ? undefined : site.getFileName();
    if (file !== undefined && file !== null) {
      const name = file.startsWith(base) ? file.slice(base.length) : "";
      const stretches = Object.hasOwn(files, name) ? files[name] : undefined;
      const index =
        stretches === undefined
          ? NO_UNIT
          : unitAt(
              stretches,
              site.getLineNumber() ?? 0,
              site.getColumnNumber() ?? 0,
            );
      if (index !== SANDBOX_UNIT) {
        return units[index] ?? NOBODY;
      }
    }
  }
  return NOBODY;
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
