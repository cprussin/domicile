// Days and times as the history list shows them, in the viewer's time zone.

/** A day header's text: "Today" or "Yesterday" where it applies, and the date. */
export type DayLabel = {
  relative: "Today" | "Yesterday" | undefined;
  date: string;
};

/** Local midnight of the day `time` falls on. */
export const startOfDay = (time: number): number => {
  const date = new Date(time);
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
  ).getTime();
};

/**
 * The header for the day starting at `day`, as seen at `now`.
 *
 * `locale` is the page's language unless a test pins one.
 */
export const dayLabel = (
  day: number,
  now: number,
  locale?: string,
): DayLabel => ({
  date: longDate(day, locale),
  relative: relativeDay(day, startOfDay(now)),
});

/** A day's full date, such as "Friday, October 9, 2026". */
export const longDate = (day: number, locale?: string): string =>
  new Date(day).toLocaleDateString(locale, {
    day: "numeric",
    month: "long",
    weekday: "long",
    year: "numeric",
  });

/** A month's name and year, such as "October 2026". */
export const monthLabel = (month: number, locale?: string): string =>
  new Date(month).toLocaleDateString(locale, {
    month: "long",
    year: "numeric",
  });

/** The days of the week from Sunday, as a calendar heads its columns. */
export const weekdays = (locale?: string): { long: string; narrow: string }[] =>
  // Any week that starts on a Sunday.
  Array.from({ length: 7 }, (_, index) => {
    const day = new Date(2026, 0, 4 + index);
    return {
      long: day.toLocaleDateString(locale, { weekday: "long" }),
      narrow: day.toLocaleDateString(locale, { weekday: "narrow" }),
    };
  });

/** The midnight `days` after `day`'s, which is not always 24 hours each. */
export const shiftDay = (day: number, days: number): number => {
  const date = new Date(day);
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() + days,
  ).getTime();
};

/** Local midnight of the first of the month `day` is in. */
export const startOfMonth = (day: number): number => shiftMonth(day, 0);

/** Local midnight of the first of the month `months` after `day`'s. */
export const shiftMonth = (day: number, months: number): number => {
  const date = new Date(day);
  return new Date(date.getFullYear(), date.getMonth() + months, 1).getTime();
};

/** Every day of the month that starts at `month`. */
export const daysInMonth = (month: number): number[] => {
  const date = new Date(month);
  const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  return Array.from({ length: last }, (_, index) => shiftDay(month, index));
};

/** A visit's time, such as "3:42 PM". */
export const timeOfDay = (time: number, locale?: string): string =>
  new Date(time).toLocaleTimeString(locale, {
    hour: "numeric",
    minute: "2-digit",
  });

const relativeDay = (day: number, today: number): DayLabel["relative"] => {
  if (day === today) {
    return "Today";
  } else if (day === shiftDay(today, -1)) {
    return "Yesterday";
  } else {
    return undefined;
  }
};
