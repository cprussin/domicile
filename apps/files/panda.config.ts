import { packagePandaConfig } from "@domicile-desktop/sdk-component-library/panda-package-config";

export default packagePandaConfig({
  globalCss: {
    "html, body": {
      blockSize: "100%",
    },
  },
  name: "files",
  theme: {
    extend: {
      keyframes: {
        appear: { "0%": { opacity: "0" }, "100%": { opacity: "1" } },
      },
    },
  },
});
