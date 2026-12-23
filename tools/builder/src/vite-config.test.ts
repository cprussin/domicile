import { describe, expect, it } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { withViteConfig } from "./vite-config";

/** Merges `{ base: "/ours" }` over what a config that is `text` exports. */
const merged = (text: string) => {
  const file = path.join(
    mkdtempSync(path.join(tmpdir(), "vite-config-")),
    "vite.config.mjs",
  );
  writeFileSync(file, text);
  return withViteConfig(file, "build", { base: "/ours" });
};

describe("withViteConfig", () => {
  it.each([
    ["an object", `{ base: "/theirs", mode: "build" }`],
    ["a promise", `Promise.resolve({ base: "/theirs", mode: "build" })`],
    ["a function", `({ command }) => ({ base: "/theirs", mode: command })`],
    ["an async function", `async ({ command }) => ({ mode: command })`],
  ])("merges ours over %s", async (_, config) => {
    expect(await merged(`export default ${config};`)).toEqual({
      base: "/ours",
      configFile: false,
      mode: "build",
    });
  });

  it.each([".env", ".env.local", ".env.production"])(
    "refuses a NODE_ENV in %s, which Vite would put in the builder's own environment",
    async (name) => {
      const root = mkdtempSync(path.join(tmpdir(), "vite-config-"));
      writeFileSync(path.join(root, name), "VITE_NAME=desk\nNODE_ENV=test\n");

      await expect(
        withViteConfig(undefined, "build", { root }),
      ).rejects.toThrow(`${name} sets NODE_ENV`);
    },
  );

  it("refuses a config that makes no object", async () => {
    await expect(merged("export default () => {};")).rejects.toThrow(
      "must export or return an object",
    );
  });
});
