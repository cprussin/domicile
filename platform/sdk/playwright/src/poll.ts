import { setTimeout as sleep } from "node:timers/promises";

/** As long as Playwright waits for an action by default. */
export const DEFAULT_TIMEOUT = 30_000;

/** The milliseconds left until `deadline`, and at least one command's worth. */
export const leftUntil = (deadline: number): number =>
  Math.max(deadline - Date.now(), LEAST);

const EVERY = 100;
const LEAST = 1000;

/**
 * Asks `look` until it answers something other than `undefined`, for up to
 * `timeout` milliseconds, then throws what `complain` says. `look` is told how
 * many are left, and never less than one look's worth.
 */
export const poll = async <T>(
  look: (left: number) => Promise<T | undefined>,
  complain: () => string,
  timeout: number,
): Promise<T> => {
  const deadline = Date.now() + timeout;
  for (;;) {
    const found = await look(leftUntil(deadline));
    if (found !== undefined) {
      return found;
    } else if (Date.now() >= deadline) {
      throw new Error(`${complain()} (waited ${timeout} ms)`);
    } else {
      await sleep(EVERY);
    }
  }
};
