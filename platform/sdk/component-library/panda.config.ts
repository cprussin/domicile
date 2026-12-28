import { defineConfig } from "@pandacss/dev";

import { prebuiltPreset } from "./src/pandacss-preset";
import { STYLED } from "./src/styled-root";

export default defineConfig({
  exclude: [],
  hash: true,
  include: ["./src/**/*.{ts,tsx}"],
  jsxFramework: "react",
  // Component props such as content are data; styles use Panda functions.
  jsxStyleProps: "none",
  outdir: "styled-system",
  // Only what is marked as styled, so the sheet leaves a shell's own page be.
  preflight: { level: "parent", scope: `:where([${STYLED}])` },
  presets: [prebuiltPreset],
  // Stories render every control variant and font size dynamically, so Panda
  // cannot find them statically. Kept out of the preset so consumers
  // don't ship these classes.
  staticCss: {
    css: [{ properties: { fontSize: ["*"] } }],
    recipes: { control: ["*"] },
  },
});
