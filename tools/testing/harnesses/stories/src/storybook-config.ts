import pandacssPostcssPlugin from "@pandacss/dev/postcss";
import type { StorybookConfig } from "@storybook/react-vite";
import { mergeConfig } from "vite";

/**
 * A package's `.storybook/main.ts`: its `src` stories, built by Vite with
 * Panda's PostCSS plugin, plus `extra`.
 */
export const storybookConfig = (
  extra: Partial<StorybookConfig> = {},
): StorybookConfig => ({
  // Storybook reads prop types through TypeScript's native API, which fails on
  // Bun (it needs Node's `stdout._handle.fd`), so `react-docgen` reads them.
  // Remove both once that API runs on Bun.
  features: { docgenServer: false },
  framework: "@storybook/react-vite",
  stories: ["../src/**/*.stories.tsx"],
  typescript: { reactDocgen: "react-docgen" },
  viteFinal: (config) =>
    mergeConfig(config, {
      // Rolldown's lazy barrel optimization drops the `reselect` import from
      // `@base-ui/utils/store`, so `storybook build` throws
      // `createSelectorCreator is not defined` at render. Remove once Rolldown
      // fixes it.
      build: { rolldownOptions: { experimental: { lazyBarrel: false } } },
      css: { postcss: { plugins: [pandacssPostcssPlugin] } },
    }),
  ...extra,
});
