/**
 * Runs `run`, and rethrows what it throws from a task of its own: the
 * process's `uncaughtException` hears it, as in Electron, and the caller goes
 * on. `rethrow` does the rethrowing.
 */
export const apart = (run: () => void, rethrow: typeof throwApart) => {
  try {
    run();
  } catch (error) {
    rethrow(error);
  }
};

/** Throws `error` from a task of its own. */
export const throwApart = (error: unknown) => {
  setImmediate(() => {
    throw error;
  });
};
