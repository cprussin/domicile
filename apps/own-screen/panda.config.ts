import { domicilePreset } from "@domicile-desktop/sdk-component-library/pandacss-preset";
import { defineConfig } from "@pandacss/dev";

export default defineConfig({
  exclude: [],
  hash: true,
  include: [
    "./src/**/*.{ts,tsx}",
    "../../platform/sdk/component-library/src/**/*.{ts,tsx}",
  ],
  jsxFramework: "react",
  // Component props such as content are data; styles use Panda functions.
  jsxStyleProps: "none",
  outdir: "styled-system",
  preflight: true,
  presets: [domicilePreset],
});
