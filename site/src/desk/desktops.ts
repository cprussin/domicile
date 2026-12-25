// Which desktop the homepage runs: Manganese, or one of the showcase desktops
// made on Domicile. The visitor picks one by link, and it stays picked.

/** The showcase desktops, by name. */
export const SHOWCASE = ["stipple", "nightjar", "atlas"] as const;

/** One of `SHOWCASE`. */
export type Showcase = (typeof SHOWCASE)[number];

/** Every desktop the homepage can run, Manganese first. */
export const DESKTOPS = ["manganese", ...SHOWCASE] as const;

/** One of `DESKTOPS`. */
export type Desktop = (typeof DESKTOPS)[number];

/** Each desktop's name, as the visitor reads it. */
export const NAMES: Record<Desktop, string> = {
  atlas: "Atlas",
  manganese: "Manganese",
  nightjar: "Nightjar",
  stipple: "Stipple",
};

/** Where the visitor's pick is kept. */
export const PICKED = "domicile-site:desktop";

/** Whether `name` is one of `DESKTOPS`. */
export const isDesktop = (name: string | null): name is Desktop =>
  (DESKTOPS as readonly (string | null)[]).includes(name);

/** The homepage, running `desktop`. */
export const desktopAt = (desktop: Desktop): string => `/?desktop=${desktop}`;

/**
 * The desktop to run: the one the address asks for, else the one picked last,
 * else Manganese.
 */
export const pickedDesktop = (asked: string | null, kept: string | null) => {
  if (isDesktop(asked)) {
    return asked;
  } else if (isDesktop(kept)) {
    return kept;
  } else {
    return "manganese";
  }
};
