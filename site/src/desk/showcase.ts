import type { Shell } from "@domicile-desktop/sdk/shell";

import type { Showcase } from "./showcase-names";

/**
 * `showcase`'s shell, loaded only when tried: each is a few megabytes, with
 * styles for the whole page it's on.
 */
export const loadShowcase = async (showcase: Showcase): Promise<Shell> => {
  switch (showcase) {
    case "stipple": {
      return (await import("@domicile-desktop/shell-stipple")).Shell;
    }
    case "nightjar": {
      return (await import("@domicile-desktop/shell-nightjar")).Shell;
    }
    case "atlas": {
      return (await import("@domicile-desktop/shell-atlas")).Shell;
    }
  }
};
