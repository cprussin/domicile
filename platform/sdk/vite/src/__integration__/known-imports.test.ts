import { describe, expect, it } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { build } from "vite";

import { shellBuild } from "../vite-shell";

/** Why a shell whose module is `code` does not build, or `undefined`. */
const failureOf = async (code: string): Promise<string | undefined> => {
  const root = await mkdtemp(path.join(tmpdir(), "known-imports-"));
  try {
    const dependency = path.join(root, "node_modules/@domicile-desktop/clock");
    await mkdir(dependency, { recursive: true });
    await writeFile(
      path.join(dependency, "package.json"),
      JSON.stringify({
        exports: { ".": "./index.js" },
        name: "@domicile-desktop/clock",
        version: "1.0.0",
      }),
    );
    await writeFile(
      path.join(dependency, "index.js"),
      "export const clock = 1;",
    );
    await writeFile(
      path.join(root, "package.json"),
      JSON.stringify({ name: "shell", version: "1.0.0" }),
    );
    await writeFile(path.join(root, "shell.ts"), code);
    const shell = shellBuild({ entry: "shell.ts" });
    return await build({
      build: { ...shell.build, outDir: "out" },
      configFile: false,
      logLevel: "silent",
      plugins: shell.plugins,
      root,
    }).then(
      () => undefined,
      (failure: unknown) => String(failure).replaceAll(root, ""),
    );
  } finally {
    await rm(root, { force: true, recursive: true });
  }
};

describe("a shell build", () => {
  it("names a misspelled package and the file that imports it", async () => {
    const failure = await failureOf('import "@domicile-desktop/clokc";');
    expect(failure).toContain(
      '/shell.ts imports "@domicile-desktop/clokc", which doesn\'t exist.',
    );
    expect(failure).not.toContain("external");
  });

  it("names a path its package doesn't have", async () => {
    expect(await failureOf('import "@domicile-desktop/clock/nope";')).toContain(
      '/shell.ts imports "@domicile-desktop/clock/nope", which doesn\'t exist.',
    );
  });

  it("builds an import that is there", async () => {
    expect(
      await failureOf(
        'import { clock } from "@domicile-desktop/clock"; export const Shell = () => clock;',
      ),
    ).toBeUndefined();
  });
});
