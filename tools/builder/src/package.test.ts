import { describe, expect, it } from "bun:test";

import {
  installedName,
  noModule,
  originsOf,
  packageProject,
  permissionsOf,
  prebuiltOf,
  reasonsOf,
  sitesOf,
  unpublished,
} from "./package";

describe("packageProject", () => {
  it("is one directory per package, under the cache", () => {
    const one = packageProject("/c", "github:me/shell");
    expect(one.startsWith("/c/packages/")).toBe(true);
    expect(packageProject("/c", "github:me/shell")).toBe(one);
    expect(packageProject("/c", "my-shell")).not.toBe(one);
  });
});

describe("installedName", () => {
  it("is the one package the project was made to install", () => {
    expect(
      installedName({ dependencies: { "my-shell": "github:me/shell" } }),
    ).toBe("my-shell");
  });

  it("refuses a project of none, or of more than one", () => {
    expect(() => installedName({})).toThrow();
    expect(() => installedName({ dependencies: { a: "1", b: "1" } })).toThrow();
  });
});

describe("prebuiltOf", () => {
  it("is the module a package's `domicile.shell` names, or none", () => {
    expect(prebuiltOf('{"domicile":{"shell":"dist/shell.js"}}')).toBe(
      "dist/shell.js",
    );
    expect(prebuiltOf('{"main":"src/index.ts"}')).toBeUndefined();
    expect(prebuiltOf('{"domicile":{"origins":[]}}')).toBeUndefined();
  });
});

describe("originsOf", () => {
  it("is the origins a package's `domicile.origins` names, or none", () => {
    expect(
      originsOf('{"domicile":{"origins":["https://api.example.com"]}}'),
    ).toEqual(["https://api.example.com"]);
    expect(originsOf('{"domicile":{"shell":"dist/shell.js"}}')).toEqual([]);
    expect(originsOf("{}")).toEqual([]);
  });
});

describe("a package that can't be a shell", () => {
  it("says which file its `domicile.shell` names and does not have", () => {
    expect(unpublished("my-shell", "dist/shell.js")).toBe(
      `my-shell's package.json names dist/shell.js as its shell, and the package has no such file. Its author needs to build it before publishing, and list it in "files" if git ignores it.`,
    );
  });

  it("says what to add when no module is found", () => {
    expect(noModule("my-shell")).toBe(
      `my-shell has no module to start: its package.json names none, or one the package does not have. Its author needs "domicile": { "shell": "dist/shell.js" } in it for a built one, or "exports" for an entry Domicile builds.`,
    );
  });
});

describe("permissionsOf", () => {
  it("tells an empty list, which allows nothing, from none", () => {
    expect(
      permissionsOf('{"domicile":{"permissions":["sound","keep-awake"]}}'),
    ).toEqual(["sound", "keep-awake"]);
    expect(permissionsOf('{"domicile":{"permissions":[]}}')).toEqual([]);
    expect(
      permissionsOf('{"domicile":{"shell":"dist/shell.js"}}'),
    ).toBeUndefined();
    expect(permissionsOf("{}")).toBeUndefined();
  });
});

describe("reasonsOf", () => {
  it("reads why the shell wants each permission", () => {
    expect(
      reasonsOf('{"domicile":{"reasons":{"screen":"For the Record button"}}}'),
    ).toEqual({ screen: "For the Record button" });
    expect(reasonsOf('{"domicile":{"permissions":["screen"]}}')).toEqual({});
    expect(reasonsOf("{}")).toEqual({});
  });
});

describe("sitesOf", () => {
  it("reads the websites a package lists", () => {
    expect(
      sitesOf(
        '{"domicile":{"sites":{"https://a.example":{"reason":"For mail"},"https://b.example":{}}}}',
      ),
    ).toEqual([
      {
        reason: "For mail",
        site: "https://a.example",
      },
      { reason: undefined, site: "https://b.example" },
    ]);
    expect(sitesOf("{}")).toEqual([]);
  });
});
