// The page the engine serves as `chrome://domicile-own-screen/`. Its colors are
// always the dark ones: the screen's backdrop is charcoal in both themes.

import "./zod-without-eval";

import { followReducedMotion } from "@domicile-desktop/sdk-component-library/media-theme-source";
import { applyTheme } from "@domicile-desktop/sdk-component-library/theme-core";

import { engine } from "./engine";
import { mountPage } from "./mount-page";

import "@domicile-desktop/sdk-component-library/fonts/inter.css";
import "./global.css";

applyTheme("dark");
followReducedMotion();
// Loaded first, so the question never goes up without its words. A font that
// fails to load says so in the log, and the page asks in another.
void document.fonts.load("1rem Inter").finally(() => {
  mountPage(document.body, engine);
});
