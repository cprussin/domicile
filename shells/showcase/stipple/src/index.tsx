// Entry point: `Shell` takes the desktop and mounts Stipple into it.

import type { Shell as ShellModule } from "@domicile-desktop/sdk/shell";
import { mount } from "@domicile-desktop/sdk-react/mount";
import type { BarMenu } from "@domicile-desktop/showcase-kit/bar-menus";
import { BarMenusProvider } from "@domicile-desktop/showcase-kit/bar-menus";
import { themeDialogs } from "@domicile-desktop/showcase-kit/dialog-theme";

import { Desktop } from "./Desktop";

import "@fontsource/departure-mono/400.css";
import "@fontsource/jersey-10/400.css";
import "./stipple.css";

export { options } from "./options";

/** The shell, with `barMenus` from the page it runs on added to its bar. */
export const shellWith =
  ({ barMenus }: { barMenus: readonly BarMenu[] }): ShellModule =>
  (root, domicile) => {
    themeDialogs({
      accent: "#000",
      background: "#fff",
      font: "'Jersey 10'",
      foreground: "#000",
      light: true,
      radius: "0",
    });
    mount(() => (
      <BarMenusProvider menus={barMenus}>
        <Desktop />
      </BarMenusProvider>
    ))(root, domicile);
  };

export const Shell: ShellModule = shellWith({ barMenus: [] });
