import { applyTheme } from "@domicile-desktop/sdk-component-library/theme-core";

import { followReducedMotion } from "./reduced-motion";

import "@domicile-desktop/sdk-component-library/fonts/inter.css";
import "./global.css";

/** Sets up what each page here looks like, then has `mount` draw it. */
export const startPage = (mount: () => void): void => {
  applyTheme("dark");
  followReducedMotion();
  // Loaded first, so a page never goes up without its words. A font that fails
  // to load says so in the log, and the page is drawn in another.
  void document.fonts.load("1rem Inter").finally(mount);
};
