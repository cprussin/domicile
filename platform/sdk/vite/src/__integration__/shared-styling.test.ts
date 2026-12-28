import { describe, expect, it } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { build } from "vite";

import { shellBuild } from "../vite-shell";

const LIBRARY = "node_modules/@domicile-desktop/sdk-component-library";

/** Files of the component library a shell's packages share a runtime with. */
const library = (runtime: Readonly<Record<string, string>>) => ({
  ...styledSystem(LIBRARY, runtime),
  [`${LIBRARY}/package.json`]: JSON.stringify({
    exports: { "./pandacss-preset": "./src/pandacss-preset.js" },
    name: "@domicile-desktop/sdk-component-library",
  }),
  [`${LIBRARY}/src/pandacss-preset.js`]: "export {};\n",
});

/** A package in the build that exports `name`, styled by its own runtime. */
const styled = (name: string, runtime: Readonly<Record<string, string>>) => ({
  ...styledSystem(name, runtime),
  [`${name}/index.js`]: `import { css } from "./styled-system/css";\nexport const ${name} = () => css("${name}");\n`,
});

/** `runtime`'s modules as the `styled-system` in `directory`. */
const styledSystem = (
  directory: string,
  runtime: Readonly<Record<string, string>>,
) =>
  Object.fromEntries(
    Object.entries(runtime).map(([file, text]) => [
      `${directory}/styled-system/${file}`,
      text,
    ]),
  );

/** A styling runtime whose `css` marks what it makes with `helper`. */
const runtime = (helper: string) => ({
  "css/css.js":
    'import { mark } from "../helpers";\nexport const css = (name) => mark("css-runtime", name);\n',
  "css/index.js": 'export * from "./css";\n',
  "helpers.js": `export const mark = (by, name) => [by, "${helper}", name].join();\n`,
});

/** Builds a shell of `bar` and `lock` with `files`, and returns its module. */
const buildShell = async (
  files: Readonly<Record<string, string>>,
): Promise<string> => {
  const root = await mkdtemp(path.join(tmpdir(), "shared-styling-"));
  try {
    for (const [file, text] of Object.entries({
      "package.json": JSON.stringify({ name: "shell", version: "1.0.0" }),
      "src/index.js":
        'import { bar } from "../bar";\nimport { lock } from "../lock";\nexport const Shell = () => bar() + lock();\n',
      ...files,
    })) {
      await mkdir(path.dirname(path.join(root, file)), { recursive: true });
      await writeFile(path.join(root, file), text);
    }
    const shell = shellBuild({ entry: "src/index.js" });
    await build({
      build: { ...shell.build, outDir: "out", sourcemap: false },
      configFile: false,
      logLevel: "error",
      plugins: shell.plugins,
      root,
    });
    return await readFile(path.join(root, "out", "shell.js"), "utf8");
  } finally {
    await rm(root, { force: true, recursive: true });
  }
};

/** How many times `text` is in `module`. */
const count = (module: string, text: string): number =>
  module.split(text).length - 1;

describe("a shell build's styling runtime", () => {
  it("is one copy where its packages' are the same as the library's", async () => {
    const module = await buildShell({
      ...library(runtime("untouched-css")),
      ...styled("bar", runtime("untouched-css")),
      ...styled("lock", runtime("untouched-css")),
    });

    expect(count(module, "css-runtime")).toBe(1);
    expect(count(module, "untouched-css")).toBe(1);
  });

  it("is the shell's own copy where only that is the same", async () => {
    const module = await buildShell({
      ...library(runtime("untouched-css")),
      ...styledSystem(".", runtime("themed")),
      ...styled("bar", runtime("themed")),
      ...styled("lock", runtime("themed")),
    });

    expect(count(module, "css-runtime")).toBe(1);
    expect(count(module, "themed")).toBe(1);
    expect(count(module, "untouched-css")).toBe(0);
  });

  it("keeps a package's own copy where a module it imports differs", async () => {
    const module = await buildShell({
      ...library(runtime("untouched-css")),
      ...styled("bar", runtime("untouched-css")),
      ...styled("lock", runtime("themed")),
    });

    expect(count(module, "css-runtime")).toBe(2);
    expect(count(module, "untouched-css")).toBe(1);
    expect(count(module, "themed")).toBe(1);
  });

  it("is each package's own copy without the library", async () => {
    const module = await buildShell({
      ...styled("bar", runtime("untouched-css")),
      ...styled("lock", runtime("untouched-css")),
    });

    expect(count(module, "css-runtime")).toBe(2);
  });
});
