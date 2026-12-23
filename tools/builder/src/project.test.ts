import { describe, expect, it } from "bun:test";

import {
  buildTools,
  cacheKey,
  checkInstalls,
  missingPackages,
  parseManifest,
  projectOf,
  settingsOf,
  specOf,
  toolOutputsOf,
  uninstalledPackages,
  viteConfigOf,
} from "./project";

const holdsHome = (directory: string) =>
  ["/", "/home", "/home/me"].includes(directory);

describe("projectOf", () => {
  it("is never a directory that holds the user's home", () => {
    expect(
      projectOf(
        "/home/me/desk/bar/domicile.tsx",
        (file) => file === "/home/me/package.json",
        holdsHome,
      ),
    ).toBe("/home/me/desk/bar");
  });

  it("is the nearest directory above the entry with a package.json", () => {
    const has = new Set(["/home/me/desk/package.json"]);
    expect(
      projectOf(
        "/home/me/desk/bar/domicile.tsx",
        (file) => has.has(file),
        holdsHome,
      ),
    ).toBe("/home/me/desk");
  });

  it("is the entry's own directory where nothing above has one", () => {
    expect(
      projectOf("/home/me/desk/domicile.tsx", () => false, holdsHome),
    ).toBe("/home/me/desk");
  });
});

describe("toolOutputsOf", () => {
  it("is what Panda writes in a project with a config for it", () => {
    const has = new Set([
      "/home/me/desk/panda.config.ts",
      "/home/me/node_modules",
      "/node_modules",
    ]);
    expect(toolOutputsOf("/home/me/desk", (file) => has.has(file))).toEqual([
      {
        directory: "/home/me/desk/styled-system",
        within: "/home/me/desk",
      },
      {
        directory: "/home/me/node_modules/.panda",
        within: "/home/me/node_modules",
      },
    ]);
  });

  it("is nothing for a project without one", () => {
    expect(toolOutputsOf("/home/me/desk", () => false)).toEqual([]);
  });
});

describe("buildTools", () => {
  it("is each package at the version the shell builds with, if it says", () => {
    expect(
      buildTools(["clsx", "react-kit", "vite"], {
        devDependencies: { vite: "^8" },
        peerDependencies: { "react-kit": "^2" },
      }),
    ).toEqual(["clsx", "react-kit@^2", "vite@^8"]);
  });

  it("leaves out a version only the shell's own workspace knows", () => {
    expect(
      buildTools(["react-kit", "vite"], {
        devDependencies: { "react-kit": "workspace:*", vite: "catalog:" },
      }),
    ).toEqual(["react-kit", "vite"]);
  });
});

describe("specOf", () => {
  const entry = "/home/me/desk/one.tsx";

  it("is the directory of a shell's package", () => {
    expect(
      specOf(entry, "/home/me/desk", { domicile: { shell: "one.tsx" } }),
    ).toBe("/home/me/desk");
  });

  it("is the entry's own in any other, so agreeing to one is to it alone", () => {
    expect(specOf(entry, "/home/me/desk", { dependencies: {} })).toBe(entry);
    expect(specOf(entry, "/home/me/desk", undefined)).toBe(entry);
  });
});

describe("settingsOf", () => {
  it("is the project's env files and its tools' configs", () => {
    const settings = [
      ".env",
      ".env.production",
      "panda.config.mjs",
      "tailwind.config.cjs",
      "tsconfig.app.json",
      "uno.config.ts",
    ];

    expect(
      settingsOf("/desk", [
        ...settings,
        ".environment",
        "config.ts",
        "package.json",
        "shell.tsx",
      ]),
    ).toEqual(settings.map((name) => `/desk/${name}`));
  });
});

describe("viteConfigOf", () => {
  it("is the project's vite config", () => {
    const has = new Set(["/home/me/desk/vite.config.mts"]);
    expect(viteConfigOf("/home/me/desk", (file) => has.has(file))).toBe(
      "/home/me/desk/vite.config.mts",
    );
  });

  it("is `undefined` for a project without one", () => {
    expect(viteConfigOf("/home/me/desk", () => false)).toBeUndefined();
  });
});

describe("missingPackages", () => {
  it("is what the entry imports that the project does not list", () => {
    expect(
      missingPackages(new Set(["zod", "date-fns"]), {
        dependencies: { zod: "^4" },
      }),
    ).toEqual(["date-fns"]);
  });

  // `bun add -d` puts a build tool here; adding it again would move it to
  // another version, on every start.
  it.each(["devDependencies", "optionalDependencies", "peerDependencies"])(
    "counts what the project lists in its %s",
    (group) => {
      expect(
        missingPackages(new Set(["zod"]), { [group]: { zod: "^4" } }),
      ).toEqual([]);
    },
  );

  // A project's vite config can give these a meaning.
  it("never asks for an import that can't name a package", () => {
    expect(
      missingPackages(
        new Set(["~", "@", "@/bar", "#theme", "virtual:uno.css", "https:"]),
        undefined,
      ),
    ).toEqual([]);
  });

  it("never asks for Domicile's own packages or React, which come from Domicile", () => {
    expect(
      missingPackages(
        new Set(["@domicile-desktop/manganese", "react", "react-dom"]),
        undefined,
      ),
    ).toEqual([]);
  });

  // A vite config commonly imports `node:path`.
  it("never asks for the runtime's built-in modules", () => {
    expect(
      missingPackages(new Set(["node:path", "path", "bun"]), undefined),
    ).toEqual([]);
  });
});

describe("uninstalledPackages", () => {
  it("is what a package imports that was not installed with it", () => {
    const has = new Set([
      "/cache/node_modules/zod/package.json",
      "/cache/node_modules/desk/node_modules/vite/package.json",
    ]);
    expect(
      uninstalledPackages(
        new Set(["zod", "vite", "a-plugin", "date-fns"]),
        "/cache/node_modules/desk",
        { devDependencies: { "a-plugin": "^4" } },
        (file) => has.has(file),
      ),
    ).toEqual(["a-plugin@^4", "date-fns"]);
  });
});

describe("checkInstalls", () => {
  const listsOnly = parseManifest('{"domicile":{"installs":false}}');

  it("refuses a package the project does not list, when its manifest says to", () => {
    expect(() => checkInstalls(["left-pad"], listsOnly)).toThrow("left-pad");
    expect(() => checkInstalls([], listsOnly)).not.toThrow();
  });

  it("lets any other project have it installed", () => {
    expect(() =>
      checkInstalls(["left-pad"], parseManifest("{}")),
    ).not.toThrow();
    expect(() => checkInstalls(["left-pad"], undefined)).not.toThrow();
  });
});

describe("cacheKey", () => {
  const files = new Map([
    ["/desk/a.ts", "a"],
    ["/desk/b.ts", "b"],
  ]);

  it("is the same for the same files, lockfile and Domicile", () => {
    expect(cacheKey(files, "lock", "/d", "1")).toBe(
      cacheKey(new Map([...files].reverse()), "lock", "/d", "1"),
    );
  });

  it("moves with any file, the lockfile, or Domicile's path or version", () => {
    const key = cacheKey(files, "lock", "/d", "1");
    expect(
      cacheKey(new Map([...files, ["/desk/b.ts", "c"]]), "lock", "/d", "1"),
    ).not.toBe(key);
    expect(cacheKey(files, "lock2", "/d", "1")).not.toBe(key);
    expect(cacheKey(files, "lock", "/e", "1")).not.toBe(key);
    expect(cacheKey(files, "lock", "/d", "2")).not.toBe(key);
  });
});
