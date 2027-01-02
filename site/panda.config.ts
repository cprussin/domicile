import { websitePandaConfig } from "@domicile-desktop/site-kit/panda-website-config";
import { defineConfig } from "@pandacss/dev";

export default defineConfig(
  websitePandaConfig({
    globalCss: {
      // In-page links glide to their section, unless motion is turned down.
      // `:root`, not `html`: the preset has an `html` rule this would replace.
      ":root": { _motionSafe: { scrollBehavior: "smooth" } },
      // ...and stop below a sticky header, not under it.
      ":root:has([data-sticky-header])": {
        scrollPaddingBlockStart: { md: 16 },
      },
    },
    theme: {
      extend: {
        keyframes: {
          // The shield on the privacy chapter's awful website, asking.
          nudge: {
            "0%, 80%, 100%": { transform: "none" },
            "86%, 94%": { transform: "rotate(-3deg) scale(1.06)" },
            "90%": { transform: "rotate(3deg) scale(1.06)" },
          },
          // A panel dropping from the homepage desk's bar.
          panelIn: {
            "0%": { opacity: "0", transform: "translateY(-6px) scale(0.97)" },
          },
          // The boot splash going when no script ever says to.
          splashGiveUp: {
            "100%": { opacity: "0", visibility: "hidden" },
          },
          // The boot splash's words coming in once a boot is slow enough.
          splashIn: {
            "0%": { opacity: "0" },
          },
          // The boot splash's bar: a glint that sweeps across, over and over.
          splashSweep: {
            "0%": { transform: "translateX(-100%)" },
            "100%": { transform: "translateX(250%)" },
          },
        },
        semanticTokens: {
          colors: {
            // Each product's color. `Accent` sets `accent` to one of them.
            domicile: {
              value: {
                _light: "{colors.violet.700}",
                base: "{colors.violet.400}",
              },
            },
            // The preset's `accent`, by name, so it survives inside Domicile's.
            manganese: {
              value: { _light: "{colors.cyan.700}", base: "{colors.cyan.500}" },
            },
            // Code blocks, by highlight.js scope. Code blocks are dark in both
            // themes, so these are too.
            syntax: {
              attr: { value: "{colors.amber.400}" },
              comment: { value: "{colors.neutral.500}" },
              function: { value: "{colors.violet.300}" },
              ground: { value: "{colors.neutral.950}" },
              keyword: { value: "{colors.pink.400}" },
              number: { value: "{colors.rose.300}" },
              plain: { value: "{colors.neutral.200}" },
              property: { value: "{colors.blue.300}" },
              punctuation: { value: "{colors.neutral.400}" },
              string: { value: "{colors.lime.300}" },
              tag: { value: "{colors.sky.300}" },
            },
          },
        },
        tokens: {
          aspectRatios: {
            // The captures' shape: crux's nested output is 1920x1200.
            screen: { value: "16 / 10" },
          },
          colors: {
            // Other products' colors, from Simple Icons, for their logos.
            brand: {
              bitwarden: { value: "#175DDC" },
              darkReader: { value: "#141E24" },
              discord: { value: "#5865F2" },
              // The logos are drawn in white on their color.
              glyph: { value: "#FFFFFF" },
              gmail: { value: "#EA4335" },
              googleCalendar: { value: "#4285F4" },
              googleTranslate: { value: "#4285F4" },
              grammarly: { value: "#027E6F" },
              npm: { value: "#CB3837" },
              uBlockOrigin: { value: "#800000" },
            },
          },
        },
      },
    },
  }),
);
