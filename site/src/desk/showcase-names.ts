/** The desktops made on Domicile that visitors can try, by their pages' names. */
export const SHOWCASE = ["stipple", "nightjar", "atlas"] as const;

/** One of `SHOWCASE`. */
export type Showcase = (typeof SHOWCASE)[number];

/** Whether `name` is one of `SHOWCASE`. */
export const isShowcase = (name: string): name is Showcase =>
  (SHOWCASE as readonly string[]).includes(name);

/** Where `showcase` runs, for a visitor to try. */
export const tryAt = (showcase: Showcase): string => `/desk/try/${showcase}`;
