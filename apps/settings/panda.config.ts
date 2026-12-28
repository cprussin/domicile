import { packagePandaConfig } from "@domicile-desktop/sdk-component-library/panda-package-config";

export default packagePandaConfig({
  globalCss: {
    "html, body, #root": {
      blockSize: "100%",
    },
  },
  name: "settings",
  theme: {
    extend: {
      keyframes: {
        // The row a search opened, marked as its page arrives.
        flash: {
          "0%, 40%": { backgroundColor: "{colors.accentTint}" },
          "100%": { backgroundColor: "transparent" },
        },
        // A page or panel arriving.
        rise: {
          "0%": { opacity: "0", transform: "translateY({spacing.1.5})" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
      },
    },
  },
});
