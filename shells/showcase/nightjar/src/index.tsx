// Entry point: `Shell` takes the desktop and mounts Nightjar into it.

import type { Shell as ShellModule } from "@domicile-desktop/sdk/shell";
import { mount } from "@domicile-desktop/sdk-react/mount";
import type { BarMenu } from "@domicile-desktop/showcase-kit/bar-menus";
import { BarMenusProvider } from "@domicile-desktop/showcase-kit/bar-menus";
import { themeDialogs } from "@domicile-desktop/showcase-kit/dialog-theme";

import { Desktop } from "./Desktop";
import { keptLook, PALETTE } from "./look";

import "@fontsource/commit-mono/400.css";
import "@fontsource/commit-mono/700.css";
import "./nightjar.css";

export { options } from "./options";

/** The shell, with `barMenus` from the page it runs on added to its bar. */
export const shellWith =
  ({ barMenus }: { barMenus: readonly BarMenu[] }): ShellModule =>
  (root, domicile) => {
    const { palette } = keptLook.read();
    const { background, text } = PALETTE[palette];
    themeDialogs({
      accent: text,
      background,
      font: "'Commit Mono'",
      foreground: text,
      light: palette === "paper",
      radius: "0",
    });
    mount(() => (
      <BarMenusProvider menus={barMenus}>
        <Desktop />
      </BarMenusProvider>
    ))(root, domicile);
  };

export const Shell: ShellModule = shellWith({ barMenus: [] });
