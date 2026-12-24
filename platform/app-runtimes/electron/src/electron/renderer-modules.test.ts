import { describe, expect, it } from "bun:test";
import { Err, Ok } from "@cprussin/option-result";
import { createRendererModules, MODULES_CHANNEL } from "./renderer-modules.ts";

const setUp = () => {
  const told: unknown[][] = [];
  const modules = createRendererModules({
    clipboard: {
      readText: (...args: unknown[]) => {
        told.push(args);
        return "copied";
      },
    },
    shell: {
      openExternal: (url: unknown) =>
        url === "https://example.com"
          ? Promise.resolve()
          : Promise.reject(new Error("no app opens it")),
    },
  });
  return { modules, told };
};

const page = { hasNode: true };

describe("the electron modules of a page with Node", () => {
  it("answers each call with the app's own module's answer", async () => {
    const { modules, told } = setUp();
    const answer = modules.answer(page, MODULES_CHANNEL, [
      "clipboard",
      "readText",
      "selection",
    ]);
    expect(await answer).toEqual(Ok({ result: "copied" }));
    expect(told).toEqual([["selection"]]);
    expect(
      await modules.answer(page, MODULES_CHANNEL, [
        "shell",
        "openExternal",
        "https://example.com",
      ]),
    ).toEqual(Ok({ result: undefined }));
  });

  it("fails a call as the module does", async () => {
    const { modules } = setUp();
    expect(
      await modules.answer(page, MODULES_CHANNEL, [
        "shell",
        "openExternal",
        "nothing:",
      ]),
    ).toEqual(Err("no app opens it"));
  });

  it("leaves every other channel to the app", () => {
    const { modules } = setUp();
    expect(modules.answer(page, "copy", ["clipboard", "readText"])).toBe(
      undefined,
    );
  });

  it("refuses a sandboxed page, which has none of them in Electron", async () => {
    const { modules, told } = setUp();
    expect(
      await modules.answer({ hasNode: false }, MODULES_CHANNEL, [
        "clipboard",
        "readText",
      ]),
    ).toEqual(Err("a sandboxed page has no clipboard.readText"));
    expect(told).toEqual([]);
  });

  it("refuses what isn't one of the modules' own calls", async () => {
    const { modules } = setUp();
    for (const [module, method] of [
      ["shell", "valueOf"],
      ["shell", "toString"],
      ["toString", "call"],
      ["app", "quit"],
    ]) {
      expect(
        await modules.answer(page, MODULES_CHANNEL, [module, method]),
      ).toEqual(Err(`electron has no ${module}.${method} for a page`));
    }
  });

  it("refuses a call that names no module", async () => {
    const { modules } = setUp();

    expect(await modules.answer(page, MODULES_CHANNEL, [5])).toEqual(
      Err("a call names a module and its method"),
    );
  });
});
