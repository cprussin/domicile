import type { NextConfig } from "next";

const config: NextConfig = {
  // Old links (www.domicile-desktop.com/work redirects here keeping the path).
  redirects: async () => [
    { destination: "/", permanent: true, source: "/work" },
  ],
  // The component library ships TypeScript source, not a build.
  transpilePackages: [
    "@domicile-desktop/sdk-component-library",
    "@domicile-desktop/site-kit",
  ],
};

export default config;
