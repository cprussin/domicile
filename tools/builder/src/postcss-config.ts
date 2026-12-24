import path from "node:path";

import type { Plugin } from "vite";
import { preprocessCSS } from "vite";

/**
 * Says to move a PostCSS config that fails to load to the vite config.
 *
 * Vite loads the file itself, which the runtime sandbox refuses. The builder
 * loads the vite config, and builds again when it changes.
 */
export const postcssConfigLoads = (): Plugin => ({
  // Any CSS has Vite load the config, which it otherwise does at the first
  // stylesheet: too late for `serve` to fail.
  configResolved: async (config) => {
    try {
      await preprocessCSS("", path.join(config.root, "empty.css"), config);
    } catch (error) {
      throw new Error(
        `This project's PostCSS config didn't load. Move it to \`css.postcss\` in a vite.config.\n${String(error)}`,
        { cause: error },
      );
    }
  },
  name: "domicile:postcss-config",
});
