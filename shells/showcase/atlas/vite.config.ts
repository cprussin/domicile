import { shellBuild } from "@domicile-desktop/sdk-vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const shell = shellBuild({ entry: "src/index.tsx" });

export default defineConfig({
  base: "./",
  build: { ...shell.build, outDir: ".vite/renderer/main_window" },
  plugins: [react(), ...shell.plugins],
});
