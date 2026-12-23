import pandacssPostcssPlugin from "@pandacss/dev/postcss";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Builds the page `chrome://domicile-own-screen/` serves: `index.html` and the
// files it loads. chrome:// runs no inline script, so none is emitted.
export default defineConfig({
  base: "./",
  build: {
    // The page loads from disk, so its size costs no download.
    chunkSizeWarningLimit: 2000,
    // It loads at once, in an engine that knows `modulepreload`.
    modulePreload: { polyfill: false },
    outDir: ".vite/page",
    target: "esnext",
  },
  css: {
    postcss: {
      // @pandacss/dev bundles another postcss version than Vite, so the
      // plugin types differ; the runtime shapes are the same. See
      // shell-manganese's vite.config.ts.
      plugins: [pandacssPostcssPlugin as never],
    },
  },
  plugins: [react()],
});
