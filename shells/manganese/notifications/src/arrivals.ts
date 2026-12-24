import type { Notification } from "@domicile-desktop/sdk/notification";

/** What a page was told before: a list, or by the page before it, a time. */
export type Told = readonly Notification[] | { toasted: number };

/**
 * The notifications in `next` that are new since `told`.
 *
 * The compositor always sends the full list, so news is the difference: an
 * unseen id, or a replaced one with a new `time`. A page's first list is news
 * from after the last page's, so a reload toasts only what came meanwhile.
 */
export const arrivals = (
  told: Told,
  next: readonly Notification[],
): Notification[] =>
  "toasted" in told
    ? next.filter(({ time }) => time > told.toasted)
    : next.filter(
        (notification) =>
          !told.some(
            ({ id, time }) =>
              id === notification.id && time === notification.time,
          ),
      );
