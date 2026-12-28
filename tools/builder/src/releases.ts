// When a package's versions were published, as its registry says.

import { z } from "zod";

import { printable } from "./printable";

const DAY = 24 * 60 * 60 * 1000;

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const infoSchema = z.looseObject({
  "dist-tags": z.looseObject({ latest: z.string().optional() }).optional(),
  time: z.record(z.string(), z.string()).optional(),
});

export type Releases = {
  readonly latest: string | undefined;
  /** When each version was published. Some registries don't say. */
  readonly times: Readonly<Record<string, string>>;
};

/** Read what `bun info <package> --json` prints. */
export const parseReleases = (text: string): Releases => {
  const { "dist-tags": tags, time } = infoSchema.parse(JSON.parse(text));
  return { latest: tags?.latest, times: time ?? {} };
};

/** When `version` was published, as `December 12, 10 days ago`. */
export const publishedOn = (
  releases: Releases,
  version: string,
  now: Date,
): string | undefined => {
  const time = timeOf(releases, version);
  return time === undefined
    ? undefined
    : `${dayOf(time, now)}, ${daysAs(daysSince(time, now), "ago", "today")}`;
};

/** The day `version` was published, as `December 12`. */
export const publishDay = (
  releases: Releases,
  version: string,
  now: Date,
): string | undefined => {
  const time = timeOf(releases, version);
  return time === undefined ? undefined : dayOf(time, now);
};

/** How old `version` is, as `10 days old`. */
export const ageOf = (
  releases: Releases,
  version: string,
  now: Date,
): string | undefined => {
  const time = timeOf(releases, version);
  return time === undefined
    ? undefined
    : daysAs(daysSince(time, now), "old", "less than a day old");
};

/** Whether `version` is less than `wait` days old. */
export const isHeldBack = (
  releases: Releases,
  version: string,
  wait: number | undefined,
  now: Date,
): boolean => {
  const time = timeOf(releases, version);
  return (
    time !== undefined &&
    wait !== undefined &&
    now.getTime() - time.getTime() < wait * DAY
  );
};

/** The latest version and its age, if it's held back. */
export const waiting = (
  releases: Releases,
  wait: number | undefined,
  now: Date,
): { age: string; version: string } | undefined => {
  const version = releases.latest;
  const age = version === undefined ? undefined : ageOf(releases, version, now);
  return version !== undefined &&
    age !== undefined &&
    isHeldBack(releases, version, wait, now)
    ? { age, version: printable(version) }
    : undefined;
};

const timeOf = (releases: Releases, version: string): Date | undefined => {
  const time = releases.times[version];
  return time === undefined
    ? undefined
    : new Date(z.iso.datetime().parse(time));
};

const dayOf = (time: Date, now: Date): string =>
  `${MONTHS[time.getMonth()]} ${time.getDate()}${
    time.getFullYear() === now.getFullYear() ? "" : `, ${time.getFullYear()}`
  }`;

const daysSince = (time: Date, now: Date): number =>
  Math.floor((now.getTime() - time.getTime()) / DAY);

const daysAs = (days: number, suffix: string, none: string): string => {
  if (days < 1) {
    return none;
  } else {
    return days === 1 ? `a day ${suffix}` : `${days} days ${suffix}`;
  }
};
