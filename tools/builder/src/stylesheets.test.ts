import { describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { build } from "vite";

import { stylesheets } from "./stylesheets";

/**
 * Builds a project whose entry imports the stylesheet `name`, with a stand-in
 * for each compiler in `compilers`, by its package.
 */
const builtWith = (
  name: string,
  compilers: Readonly<Record<string, string>> = {},
) => {
  const project = mkdtempSync(path.join(tmpdir(), "stylesheets-"));
  const entry = path.join(project, "shell.js");
  writeFileSync(entry, `import text from "./${name}"; console.log(text);`);
  writeFileSync(path.join(project, name.split("?")[0] ?? ""), ".oak {}");
  for (const [compiler, text] of Object.entries(compilers)) {
    const installed = path.join(project, "node_modules", compiler);
    mkdirSync(installed, { recursive: true });
    writeFileSync(path.join(installed, "index.mjs"), text);
    writeFileSync(
      path.join(installed, "package.json"),
      `{ "main": "index.mjs" }`,
    );
  }
  return build({
    build: { rollupOptions: { input: entry }, write: false },
    configFile: false,
    logLevel: "silent",
    plugins: [stylesheets(project)],
    root: project,
  });
};

describe("stylesheets", () => {
  it.each([
    ["a.scss", "bun add --dev sass-embedded"],
    ["a.sass", "bun add --dev sass-embedded"],
    ["a.less", "bun add --dev less"],
    ["a.styl", "can't use Stylus"],
  ])("says what %s needs where nothing compiles it", async (name, why) => {
    await expect(builtWith(name)).rejects.toThrow(why);
  });

  it("leaves an import of a stylesheet's own text to Vite", async () => {
    expect(await builtWith("a.scss?raw")).toMatchObject({
      output: [{ code: expect.stringContaining(".oak {}") }],
    });
  });

  it("gives the address of the compiled CSS", async () => {
    const built = await builtWith("a.scss?url", {
      "sass-embedded": `
        export const compileStringAsync = async () =>
          ({ css: ".ash {}  .ash { color: tan }", loadedUrls: [] });`,
    });
    expect(built).toMatchObject({
      output: [
        { code: expect.stringMatching(/assets\/a\S*\.css/) },
        { source: expect.stringContaining(".ash{color:tan}") },
      ],
    });
  });

  it("says where Less found an error", async () => {
    const less = `
      export default {
        FileManager: class { loadFile() {} },
        render: async (_, { filename }) => {
          throw { column: 7, filename, line: 2, message: "no such variable" };
        },
      };`;
    await expect(builtWith("a.less", { less })).rejects.toThrow(
      /a\.less:2:7: no such variable/,
    );
  });
});
