// The look of the ready-made portal dialogs and file picker, whose colors are
// the component library's tokens. Their names are hashed, so only a package
// that generates `styled-system` can set them.

import { applyThemeOverrides } from "@domicile-desktop/sdk-component-library/appearance";
import { STYLED } from "@domicile-desktop/sdk-component-library/styled-root";

import { token } from "../styled-system/tokens";

export type DialogTheme = {
  background: string;
  foreground: string;
  accent: string;
  /** A CSS font family. */
  font: string;
  /** Every corner's radius. */
  radius: string;
  /** Whether the background is a light one. */
  light: boolean;
};

const RADII = ["xs", "sm", "md", "lg", "xl", "2xl", "3xl", "full"] as const;

export const themeDialogs = ({
  accent,
  background,
  font,
  foreground,
  light,
  radius,
}: DialogTheme): void => {
  const root = document.documentElement;
  // The shells are drawn on the library's reset of the whole page.
  root.setAttribute(STYLED, "");
  root.dataset.theme = light ? "light" : "dark";
  root.style.setProperty("--desktop-font", font);
  applyThemeOverrides(
    {
      colors: { accent, background, foreground },
      radii: Object.fromEntries(RADII.map((size) => [size, radius])),
    },
    { token },
  );
};
