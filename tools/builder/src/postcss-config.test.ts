import { describe, expect, it } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import type { UserConfig } from "vite";
import { resolveConfig } from "vite";

import { postcssConfigLoads } from "./postcss-config";

/** Resolves `config` for a project whose `postcss.config.cjs` is `text`. */
const resolved = (text: string, config: UserConfig = {}) => {
  const root = mkdtempSync(path.join(tmpdir(), "postcss-config-"));
  writeFileSync(path.join(root, "package.json"), "{}");
  writeFileSync(path.join(root, "postcss.config.cjs"), text);
  return resolveConfig(
    { ...config, configFile: false, plugins: [postcssConfigLoads()], root },
    "build",
  );
};

describe("postcssConfigLoads", () => {
  it("says where a PostCSS config that fails to load goes, and why it failed", async () => {
    const failed = resolved(`throw new Error("birch");`);
    await expect(failed).rejects.toThrow("`css.postcss` in a vite.config");
    await expect(failed).rejects.toThrow("birch");
  });

  it("takes one that loads", async () => {
    await expect(
      resolved("module.exports = { plugins: [] };"),
    ).resolves.toBeDefined();
  });

  it("takes the vite config's own over the file", async () => {
    await expect(
      resolved(`throw new Error("birch");`, { css: { postcss: {} } }),
    ).resolves.toBeDefined();
  });
});
