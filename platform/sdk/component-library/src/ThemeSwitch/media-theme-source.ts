// The page follows the desktop's theme through a media query: Domicile sets
// `prefers-color-scheme` from its theme, and the page has no `DomicileHost` to
// read it from. `portal-appearance.ts` follows the rest of its look.

import type { Theme } from "./theme-core";
import type { ThemeSource } from "./theme-source";

/** The parts of a `MediaQueryList` the page reads. */
export type MediaQuery = {
  addEventListener: (
    type: "change",
    listener: (event: { matches: boolean }) => void,
  ) => void;
  matches: boolean;
  removeEventListener: (
    type: "change",
    listener: (event: { matches: boolean }) => void,
  ) => void;
};

/** A theme source over a `(prefers-color-scheme: light)` query. */
export const mediaThemeSource = (
  light: MediaQuery = matchMedia("(prefers-color-scheme: light)"),
): ThemeSource => ({
  onTheme: (handler) => {
    const changed = (event: { matches: boolean }) => {
      handler(themeOf(event.matches));
    };
    light.addEventListener("change", changed);
    return () => {
      light.removeEventListener("change", changed);
    };
  },
  setTheme: () => {
    throw new Error("The desktop's theme is set by the desktop");
  },
  theme: themeOf(light.matches),
  // No other windows belong to this page.
  turnWindows: () => Promise.resolve(),
});

const themeOf = (light: boolean): Theme => (light ? "light" : "dark");
