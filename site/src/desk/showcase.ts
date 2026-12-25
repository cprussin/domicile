import type { Shell } from "@domicile-desktop/sdk/shell";
import type { BarMenu } from "@domicile-desktop/showcase-kit/bar-menus";

import type { Showcase } from "./desktops";

/** What each showcase desktop's package gives. */
type ShowcaseModule = {
  shellWith: (added: { barMenus: readonly BarMenu[] }) => Shell;
};

/**
 * `showcase`'s package, loaded only when picked: each is a few megabytes, with
 * styles for the whole page it's on.
 */
export const loadShowcase = async (
  showcase: Showcase,
): Promise<ShowcaseModule> => {
  switch (showcase) {
    case "stipple": {
      return await import("@domicile-desktop/shell-stipple");
    }
    case "nightjar": {
      return await import("@domicile-desktop/shell-nightjar");
    }
    case "atlas": {
      return await import("@domicile-desktop/shell-atlas");
    }
  }
};
