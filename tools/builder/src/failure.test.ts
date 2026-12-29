import { describe, expect, it } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { evaluate } from "./evaluate";
import { reasonFor } from "./failure";

/** This checkout, which is laid out as Domicile's install is. */
const DOMICILE = path.resolve(import.meta.dir, "..", "..", "..");

describe("reasonFor", () => {
  it("is each of a failed bundle's errors, with its file and line", async () => {
    const desk = mkdtempSync(path.join(tmpdir(), "domicile-failure-"));
    const file = path.join(desk, "domicile.ts");
    writeFileSync(file, `import "./one";\nimport "./two";`);

    const failure: unknown = await evaluate(
      file,
      path.join(desk, "config.json"),
      DOMICILE,
    ).catch((failure: unknown) => failure);

    expect(reasonFor(failure)).toBe(
      `${file}:1: Could not resolve: "./one"\n${file}:2: Could not resolve: "./two"`,
    );
  });

  it("is why a config module threw, without the files and packages that loaded it", () => {
    const loading = (module: string, why: string) =>
      `Failed to load module "${module}" in package "tools/builder/src/evaluate.ts" (1 underlying failures: ${why}`;
    const why = "theme.colors.backgroud: no such token";
    const thrown = loading("/tmp/domicile-config-x/domicile.js", why);

    expect(reasonFor(new TypeError(thrown))).toBe(why);
    expect(reasonFor(new TypeError(loading("./evaluate.ts", thrown)))).toBe(
      why,
    );
  });

  it("does not name the builder", () => {
    expect(
      reasonFor(new Error('domicile-builder: "./one" names no file')),
    ).toBe('"./one" names no file');
  });

  it("is what a plugin of Domicile's says, without the build's stack", () => {
    const why = '/desk/domicile.tsx imports "@domicile-desktop/x"';
    const failure = (plugin: string) =>
      Object.assign(new Error(`Build failed with 1 error: ${why}\n    at x`), {
        errors: [Object.assign(new Error(why), { plugin })],
      });

    expect(reasonFor(failure("domicile:from-domicile"))).toBe(why);
    // Another's may say where only in the whole.
    expect(reasonFor(failure("vite:css"))).toStartWith("Build failed");
  });

  it("is any other error's message", () => {
    expect(reasonFor(new Error("no network"))).toBe("no network");
    expect(reasonFor("stopped")).toBe("stopped");
  });

  it("is plain text, as Vite colors its message on a terminal", () => {
    expect(
      reasonFor(
        new Error(
          "\u001B[31m[MISSING_EXPORT] \u001B[0m\u001B[38;5;246m│\u001B[0m x",
        ),
      ),
    ).toBe("[MISSING_EXPORT] │ x");
  });
});
