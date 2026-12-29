import { describe, expect, it } from "bun:test";

import { importGraph, mergedGraph, packageOf } from "./graph";

/** A disk of these files and nothing else. */
const disk =
  (files: Readonly<Record<string, string>>) =>
  (path: string): string | undefined =>
    files[path];

describe("importGraph", () => {
  it("follows the entry's relative imports, and names each package it imports", () => {
    const graph = importGraph(
      "/home/me/desk/domicile.tsx",
      disk({
        "/home/me/desk/domicile.tsx": `
          import { runManganese } from "@domicile-desktop/manganese";
          import { MailCount } from "./mail";
          export const Shell = runManganese({});
        `,
        "/home/me/desk/mail/index.tsx": `
          import { z } from "zod";
          import "./mail.css";
          export const MailCount = () => null;
        `,
        "/home/me/desk/mail/mail.css": "span { color: red; }",
      }),
      () => false,
    );

    expect([...graph.files.keys()].sort()).toEqual([
      "/home/me/desk/domicile.tsx",
      "/home/me/desk/mail/index.tsx",
      "/home/me/desk/mail/mail.css",
    ]);
    expect([...graph.packages].sort()).toEqual([
      "@domicile-desktop/manganese",
      "zod",
    ]);
  });

  it.each([
    ["TypeScript named as the script it compiles to", "./a.js", "a.ts"],
    ["TypeScript named as JSX", "./a.jsx", "a.tsx"],
    ["TypeScript named as an ES module", "./a.mjs", "a.mts"],
    ["an ES module's TypeScript, unnamed", "./a", "a.mts"],
    ["JSON, unnamed", "./a", "a.json"],
    ["a file imported by a Vite query", "./a.svg?raw", "a.svg"],
  ])("finds %s", (_what, specifier, file) => {
    const { files } = importGraph(
      "/desk/domicile.ts",
      disk({
        "/desk/domicile.ts": `import a from "${specifier}"; export { a };`,
        [`/desk/${file}`]: "0",
      }),
      () => false,
    );

    expect([...files.keys()]).toContain(`/desk/${file}`);
  });

  it("prefers the file an import names to one it could stand for", () => {
    const { files } = importGraph(
      "/desk/domicile.ts",
      disk({
        "/desk/a.js": "0",
        "/desk/a.ts": "0",
        "/desk/domicile.ts": `import "./a.js";`,
      }),
      () => false,
    );

    expect([...files.keys()]).toContain("/desk/a.js");
    expect([...files.keys()]).not.toContain("/desk/a.ts");
  });

  it.each(["vite.config.mts", "vite.config.cts", "vite.config.cjs"])(
    "names the packages %s imports",
    (config) => {
      const { packages } = importGraph(
        `/desk/${config}`,
        disk({ [`/desk/${config}`]: `import "vite";` }),
        () => false,
      );

      expect([...packages]).toEqual(["vite"]);
    },
  );

  // The cache key is these files, so one left out would leave an edit unseen.
  it("follows the files a stylesheet uses", () => {
    const { files } = importGraph(
      "/desk/domicile.ts",
      disk({
        "/desk/colors.css": "",
        "/desk/desk.css": `@import "./colors.css";
          @import url(fonts.css);
          @import "a-package/theme.css";
          @font-face { src: url("./mono.woff2?v=2#iefix"); }
          body { background: url("./desk.png"); }
          p { background: url(data:image/png;base64,AAAA); }`,
        "/desk/desk.png": "",
        "/desk/domicile.ts": `import "./desk.css";`,
        "/desk/fonts.css": "",
        "/desk/mono.woff2": "",
      }),
      () => false,
    );

    expect([...files.keys()].sort()).toEqual([
      "/desk/colors.css",
      "/desk/desk.css",
      "/desk/desk.png",
      "/desk/domicile.ts",
      "/desk/fonts.css",
      "/desk/mono.woff2",
    ]);
  });

  it("follows a file named by its URL, such as a worker", () => {
    const { files, packages } = importGraph(
      "/desk/domicile.ts",
      disk({
        "/desk/domicile.ts": `new Worker(
          new URL("./worker.ts", import.meta.url), { type: "module" });`,
        "/desk/worker.ts": `import "zod";`,
      }),
      () => false,
    );

    expect([...files.keys()]).toContain("/desk/worker.ts");
    expect([...packages]).toEqual(["zod"]);
  });

  // As Vite's dev server resolves one.
  it("follows an import from the project's root, which a plugin may make up instead", () => {
    const { files, packages } = importGraph(
      "/desk/src/shell.ts",
      disk({
        "/desk/src/note.ts": "",
        "/desk/src/shell.ts": `import "/src/note"; import "/@fonts/sans";`,
      }),
      () => false,
      "/desk",
    );

    expect([...files.keys()]).toEqual([
      "/desk/src/shell.ts",
      "/desk/src/note.ts",
    ]);
    expect([...packages]).toEqual([]);
  });

  it("follows an import `find` answers with a file, and names the package otherwise", () => {
    const { files, packages } = importGraph(
      "/desk/domicile.ts",
      disk({
        "/desk/domicile.ts": `import "@/parts/idle"; import "zod";`,
        "/desk/parts/idle.ts": `import "@/parts/idle"; import "./screen";`,
        "/desk/parts/screen.ts": "0",
      }),
      () => false,
      "/desk",
      (specifier) =>
        specifier === "@/parts/idle" ? "/desk/parts/idle.ts" : undefined,
    );

    expect([...files.keys()].sort()).toEqual([
      "/desk/domicile.ts",
      "/desk/parts/idle.ts",
      "/desk/parts/screen.ts",
    ]);
    expect([...packages]).toEqual(["zod"]);
  });

  it("says where a file doesn't parse", () => {
    expect(() =>
      importGraph(
        "/desk/domicile.ts",
        disk({
          "/desk/bar.ts": `const bar = 1;\nexport const items = [;`,
          "/desk/domicile.ts": `import "./bar";`,
        }),
        () => false,
      ),
    ).toThrow("/desk/bar.ts:2: Unexpected ;");
  });

  it("reads an installed package's file, and nothing it imports", () => {
    const graph = importGraph(
      "/desk/domicile.ts",
      disk({
        "/desk/domicile.ts": `import "./node_modules/kit/index.js";`,
        "/desk/node_modules/kit/index.js": `import "../../../secret.js"; import "zod";`,
        "/secret.js": "",
      }),
      () => false,
    );

    expect([...graph.files.keys()]).toEqual([
      "/desk/domicile.ts",
      "/desk/node_modules/kit/index.js",
    ]);
    expect([...graph.packages]).toEqual([]);
  });

  it("follows a file a build wrote only to others a build wrote", () => {
    const graph = importGraph(
      "/desk/domicile.ts",
      disk({
        "/desk/domicile.ts": `import "./styled-system/css.js";`,
        "/desk/styled-system/css.js": `import "./cx.js"; import "../../secret.js"; import "zod";`,
        "/desk/styled-system/cx.js": "",
        "/secret.js": "",
      }),
      (file) => file.startsWith("/desk/styled-system/"),
    );

    expect([...graph.files.keys()]).toEqual([
      "/desk/domicile.ts",
      "/desk/styled-system/css.js",
      "/desk/styled-system/cx.js",
    ]);
    expect([...graph.packages]).toEqual([]);
  });

  it("refuses a relative import that names no file", () => {
    expect(() =>
      importGraph(
        "/desk/domicile.ts",
        disk({ "/desk/domicile.ts": `import "./gone";` }),
        () => false,
      ),
    ).toThrow("./gone");
  });

  it("reaches what Sass, Less and Stylus files import", () => {
    const graph = importGraph(
      "/desk/domicile.ts",
      disk({
        "/desk/_colors.scss": "",
        "/desk/bar.less": `@import (reference) "mixins";`,
        "/desk/desk.scss": `@use "colors" as c;
          @import 'reset', "theme";
          .desk { background: url("wall.png"); content: "no file"; }`,
        "/desk/dock.sass": "@import gaps, sizes",
        "/desk/domicile.ts": `import "./desk.scss"; import "./bar.less";
          import "./dock.sass"; import "./menu.styl";`,
        "/desk/gaps.sass": "",
        "/desk/menu.styl": "@require nib/menu",
        "/desk/mixins.less": "",
        "/desk/nib/menu.styl": "",
        "/desk/reset.css": "",
        "/desk/sizes.sass": "",
        "/desk/theme/_index.scss": "",
        "/desk/unused.scss": "",
        "/desk/wall.png": "",
      }),
      () => false,
    );
    expect([...graph.files.keys()].sort()).toEqual([
      "/desk/_colors.scss",
      "/desk/bar.less",
      "/desk/desk.scss",
      "/desk/dock.sass",
      "/desk/domicile.ts",
      "/desk/gaps.sass",
      "/desk/menu.styl",
      "/desk/mixins.less",
      "/desk/nib/menu.styl",
      "/desk/reset.css",
      "/desk/sizes.sass",
      "/desk/theme/_index.scss",
      "/desk/wall.png",
    ]);
  });
});

describe("mergedGraph", () => {
  it("has every graph's files and packages", () => {
    const merged = mergedGraph([
      {
        files: new Map([["/desk/domicile.ts", "a"]]),
        packages: new Set(["zod"]),
      },
      {
        files: new Map([["/desk/vite.config.ts", "b"]]),
        packages: new Set(["zod", "vite"]),
      },
    ]);
    expect([...merged.files]).toEqual([
      ["/desk/domicile.ts", "a"],
      ["/desk/vite.config.ts", "b"],
    ]);
    expect([...merged.packages]).toEqual(["zod", "vite"]);
  });
});

describe("packageOf", () => {
  it("is the package a bare specifier is in, scoped or not", () => {
    expect(packageOf("zod")).toBe("zod");
    expect(packageOf("zod/v4")).toBe("zod");
    expect(packageOf("@domicile-desktop/sdk/key-action")).toBe(
      "@domicile-desktop/sdk",
    );
  });
});
