import type { MediaQuery } from "@domicile-desktop/sdk-component-library/media-theme-source";

/**
 * Sets `data-reduced-motion` on `root` while `reduce` matches, which the
 * preset reads to shorten every animation. Returns a function that stops.
 */
export const followReducedMotion = (
  reduce: MediaQuery = matchMedia("(prefers-reduced-motion: reduce)"),
  root: HTMLElement = document.documentElement,
): (() => void) => {
  const changed = (event: { matches: boolean }) => {
    root.toggleAttribute("data-reduced-motion", event.matches);
  };
  changed(reduce);
  reduce.addEventListener("change", changed);
  return () => {
    reduce.removeEventListener("change", changed);
  };
};
