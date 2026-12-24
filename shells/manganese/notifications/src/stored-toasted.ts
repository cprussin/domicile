import { z } from "zod";

// How far the desktop's toasts got, stored locally so a page that loads again
// tells what the user saw from what came while no page was there to show it.

/** The storage key, versioned per the persisted-state rule. */
const KEY = "notifications-toasted:v1";

const timeSchema = z.coerce.number().int().nonnegative();

/**
 * The latest `time` a page of this desktop was told of, or `0` for none.
 *
 * Parsed rather than cast: an unreadable value counts as none, and everything
 * the desktop holds toasts.
 */
export const storedToasted = (): number =>
  timeSchema.catch(0).parse(globalThis.localStorage.getItem(KEY));

/** Store `time` for the next load. */
export const storeToasted = (time: number): void => {
  globalThis.localStorage.setItem(KEY, String(time));
};
