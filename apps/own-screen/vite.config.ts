import pandacssPostcssPlugin from "@pandacss/dev/postcss";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Builds the pages `chrome://domicile-own-screen/` serves: `index.html`, the
// card's `trial.html`, and the files they load. chrome:// runs no inline script, so none is emitted.
export default defineConfig({
  base: "./",
  build: {
    // The page loads from disk, so its size costs no download.
    chunkSizeWarningLimit: 2000,
    // It loads at once, in an engine that knows `modulepreload`.
    modulePreload: { polyfill: false },
    outDir: ".vite/page",
    rolldownOptions: { input: ["index.html", "trial.html"] },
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
