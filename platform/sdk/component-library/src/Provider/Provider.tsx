import { DirectionProvider } from "@base-ui/react/direction-provider";
import type { PropsWithChildren } from "react";
import { useLayoutEffect } from "react";

import { ThemeProvider } from "../ThemeSwitch/ThemeProvider";
import type { ThemeSource } from "../ThemeSwitch/theme-source";
import "../stylesheet";

type Props = {
  /**
   * Which way the page reads. Set on the document, so popups drawn at its end
   * follow it too. Left out, the document's own `dir` stands.
   */
  direction?: "ltr" | "rtl" | undefined;
  /**
   * Reads the theme and handles toggle requests.
   *
   * Required, because the theme belongs to the desktop and must reach other
   * monitors and Wayland clients. A page with no desktop passes
   * `standaloneThemeSource()`.
   */
  theme: ThemeSource;
};

/**
 * Provides all of the component library's runtime context. Mount once at the
 * app root.
 */
export const Provider = ({
  children,
  direction,
  theme,
}: PropsWithChildren<Props>) => {
  useLayoutEffect(() => {
    if (direction !== undefined) {
      document.documentElement.setAttribute("dir", direction);
    }
  }, [direction]);
  return (
    <DirectionProvider
      direction={
        direction ?? (document.documentElement.dir === "rtl" ? "rtl" : "ltr")
      }
    >
      <ThemeProvider source={theme}>{children}</ThemeProvider>
    </DirectionProvider>
  );
};
