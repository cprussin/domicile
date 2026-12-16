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
  // The docgen server and react-docgen-typescript need the TypeScript
  // compiler API, which TypeScript 7 lacks; react-docgen reads the props.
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
