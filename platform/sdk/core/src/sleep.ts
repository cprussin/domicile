// A wait that ends early, for a loop that runs until it is stopped.

/**
 * Resolves after `ms`, or at once when `signal` aborts or has aborted. Leaves
 * no listener on `signal`, which outlives every wait of a loop.
 */
export const sleep = (ms: number, signal: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    const end = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", end);
      resolve();
    };
    const timer = setTimeout(end, signal.aborted ? 0 : ms);
    signal.addEventListener("abort", end);
  });
