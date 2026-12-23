/**
 * When `time` was, as seen at `now`: "Today, 9:05 AM", "Dec 20" or
 * "Dec 22, 2025". `locale` is the page's language unless a test pins one.
 */
export const when = (time: number, now: number, locale?: string): string => {
  const date = new Date(time);
  const today = new Date(now);
  const yesterday = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() - 1,
  );
  const clock = date.toLocaleTimeString(locale, {
    hour: "numeric",
    minute: "2-digit",
  });
  if (date.toDateString() === today.toDateString()) {
    return `Today, ${clock}`;
  } else if (date.toDateString() === yesterday.toDateString()) {
    return `Yesterday, ${clock}`;
  } else {
    return date.toLocaleDateString(locale, {
      day: "numeric",
      month: "short",
      year: date.getFullYear() === today.getFullYear() ? undefined : "numeric",
    });
  }
};
