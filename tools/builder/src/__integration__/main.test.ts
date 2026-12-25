import { beforeAll, describe, expect, it } from "bun:test";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { env } from "node:process";

import { sandboxedEnv } from "@domicile-desktop/sandbox/sandboxed-env";

import { noModule, packageProject, unpublished } from "../package";

/** The Domicile checkout, which the builder builds with. */
const ROOT = join(import.meta.dir, "../../../..");

/** The checks here run without Rust. `tests/` has those of the box itself. */
const UNCONFINED = join(import.meta.dir, "../../fixtures/unconfined");

const MAIN = "tools/builder/src/main.ts";

const VANILLA = join(ROOT, "examples/shells/vanilla/shell.js");

/** Runs the builder in the sandbox, as a Domicile install does. */
const SANDBOX = sandboxedEnv(ROOT, [MAIN]);

// Compiling the builder for the sandbox takes far longer than any build here,
// so no test's own limit counts it.
beforeAll(async () => {
  await SANDBOX;
}, 300_000);

/** Builds `entry` into a new cache, in the sandbox or as plain Bun runs it. */
const build = async (entry: string, sandboxed: boolean) => {
  const cache = await mkdtemp(join(tmpdir(), "builder-cache-"));
  const child = Bun.spawn(
    [
      "bun",
      join(ROOT, MAIN),
      "--entry",
      entry,
      "--domicile",
      ROOT,
      "--cache",
      cache,
      "--confine",
      UNCONFINED,
    ],
    {
      cwd: ROOT,
      env: {
        ...env,
        // Bun's tests set it. A user's desktop doesn't.
        NODE_ENV: undefined,
        ...(sandboxed ? await SANDBOX : {}),
      },
      stderr: "pipe",
      stdout: "pipe",
    },
  );
  const [code, stderr, steps] = await Promise.all([
    child.exited,
    new Response(child.stderr).text(),
    new Response(child.stdout).text(),
  ]);
  return { code, files: await filesIn(cache), stderr, steps };
};

/**
 * A shell of the user's, outside Domicile, whose vite config imports a plugin.
 */
const viteShell = async (files: Readonly<Record<string, string>>) => {
  const directory = await mkdtemp(join(tmpdir(), "builder-shell-"));
  for (const [name, text] of Object.entries({
    "oak.js": `
      export const oak = () => ({
        name: "oak",
        transform: {
          filter: { code: "WOOD" },
          handler: (code) => code.replace("WOOD", '"oak"'),
        },
      });`,
    "shell.ts": `export const Shell = () => [WOOD, MODE];`,
    ...files,
  })) {
    await mkdir(dirname(join(directory, name)), { recursive: true });
    await writeFile(join(directory, name), text);
  }
  return join(directory, "shell.ts");
};

/** What `output` says up to the chunk that has `text`, or its end. */
const until = async (
  output: {
    readonly read: () => Promise<{
      done: boolean;
      value?: Uint8Array | undefined;
    }>;
  },
  text: string,
  said = "",
): Promise<string> => {
  const { done, value } = await output.read();
  const heard = said + new TextDecoder().decode(value);
  return done || heard.includes(text) ? heard : until(output, text, heard);
};

/** Runs the builder with `args`, its temporary files in `scratch`, and returns the last step it reports. */
const lastStep = async (args: readonly string[], scratch = tmpdir()) => {
  const child = Bun.spawn(
    ["bun", join(ROOT, MAIN), ...args, "--confine", UNCONFINED],
    {
      cwd: ROOT,
      env: { ...env, TMPDIR: scratch },
      stdout: "pipe",
    },
  );
  const steps = await new Response(child.stdout).text();
  return JSON.parse(steps.trim().split("\n").at(-1) ?? "");
};

/** An import of a served module, by its address. */
const IMPORTED = /(?:from|import)\s*\(?"(\/[^"]+)"/g;

/** Where {@link serving} serves `entry`. */
const socketOf = (entry: string) => join(dirname(entry), "socket");

/** Starts serving `entry` in the sandbox, and reads the steps it reports. */
const serving = async (entry: string) => {
  const child = Bun.spawn(
    [
      "bun",
      join(ROOT, MAIN),
      "--serve",
      entry,
      "--socket",
      socketOf(entry),
      "--domicile",
      ROOT,
      "--cache",
      join(dirname(entry), "cache"),
      "--confine",
      UNCONFINED,
    ],
    {
      cwd: ROOT,
      env: { ...env, NODE_ENV: undefined, ...(await SANDBOX) },
      stdout: "pipe",
    },
  );
  return { child, steps: child.stdout.getReader() };
};

/**
 * Serves `entry` in the sandbox, and reads the module at `address` and each
 * one it imports, as a page does.
 */
const servedModules = async (entry: string, address: string) => {
  const { child, steps } = await serving(entry);
  try {
    expect(await until(steps, '"serving"')).toContain('"serving"');
    return await fetchedModules(socketOf(entry), address);
  } finally {
    child.kill();
    await child.exited;
  }
};

/** The text of the module at `address`, and of each one it imports, by address. */
const fetchedModules = async (socket: string, address: string) => {
  const modules = new Map<string, string>();
  const waiting = [address];
  for (const next of waiting) {
    const answer = await fetch(`http://shell${next}`, { unix: socket });
    const text = await answer.text();
    expect({ next, status: answer.status, text }).toMatchObject({
      status: 200,
    });
    modules.set(next, text);
    waiting.push(
      ...[...text.matchAll(IMPORTED)]
        .map(([, imported = ""]) => imported)
        .filter((imported) => !waiting.includes(imported)),
    );
  }
  return modules;
};

/** Builds `entry` into `cache`, and returns the last step the builder reports. */
const built = (entry: string, cache: string, scratch?: string) =>
  lastStep(["--entry", entry, "--domicile", ROOT, "--cache", cache], scratch);

/** Evaluates `config` with the Domicile installed in `libexec`, and returns the last step it reports. */
const evaluated = (libexec: string, config: string) =>
  lastStep([
    "--evaluate",
    config,
    "--domicile",
    join(libexec, "workspace"),
    "--cache",
    join(libexec, "cache"),
  ]);

/** Starts `my-shell`, already installed with `manifest` as its package.json and no other file of its own, and returns the last step the builder reports. */
const packaged = async (manifest: object) => {
  const cache = await mkdtemp(join(tmpdir(), "builder-package-"));
  const project = packageProject(cache, "my-shell");
  const installed = join(project, "node_modules/my-shell");
  await mkdir(installed, { recursive: true });
  await Promise.all([
    writeFile(
      join(project, "package.json"),
      JSON.stringify({ dependencies: { "my-shell": "1.0.0" } }),
    ),
    // From a registry that isn't npm's, so nothing is asked of npm.
    writeFile(
      join(project, "bun.lock"),
      JSON.stringify({
        lockfileVersion: 1,
        packages: {
          "my-shell": [
            "my-shell@1.0.0",
            "https://registry.domicile-desktop.com/my-shell/-/my-shell-1.0.0.tgz",
            {},
            "sha512-AAAA",
          ],
        },
        workspaces: { "": { dependencies: { "my-shell": "1.0.0" } } },
      }),
    ),
    writeFile(join(installed, "package.json"), JSON.stringify(manifest)),
  ]);
  return lastStep([
    "--package",
    "my-shell",
    "--domicile",
    ROOT,
    "--cache",
    cache,
    "--pins",
    join(cache, "pins"),
  ]);
};

/** Each file under `directory`, by its path there, with its text. */
const filesIn = async (directory: string) =>
  Object.fromEntries(
    await Promise.all(
      (await readdir(directory, { recursive: true, withFileTypes: true }))
        .filter((entry) => entry.isFile())
        .map(async (entry) => {
          const file = join(entry.parentPath, entry.name);
          return [relative(directory, file), await readFile(file, "utf8")];
        }),
    ),
  );

describe("domicile-builder", () => {
  it("builds a shell in the sandbox as plain Bun does, using nothing its policies don't grant", async () => {
    const [plain, sandboxed] = await Promise.all([
      build(VANILLA, false),
      build(VANILLA, true),
    ]);
    expect(sandboxed.code).toBe(0);
    expect(sandboxed.stderr).not.toContain("domicile-sandbox:");
    expect(Object.keys(sandboxed.files).length).toBeGreaterThan(0);
    expect(sandboxed.files).toEqual(plain.files);
  }, 60_000);

  it("says what a package is missing to be a shell", async () => {
    expect(
      await packaged({
        domicile: { shell: "dist/shell.js" },
        name: "my-shell",
      }),
    ).toEqual({
      step: "failed",
      why: unpublished("my-shell", "dist/shell.js"),
    });
    expect(await packaged({ name: "my-shell" })).toEqual({
      step: "failed",
      why: noModule("my-shell"),
    });
    expect(
      await packaged({ exports: "./src/shell.tsx", name: "my-shell" }),
    ).toEqual({
      step: "failed",
      why: noModule("my-shell"),
    });
  });

  // The shells SHELL-QUICKSTART.md teaches start the app the user types, and a
  // shell run by its path is held to what its package lists.
  it.each([
    ["react", "shell.tsx"],
    ["vanilla", "shell.js"],
  ])(
    "lets the %s example start programs",
    async (example, module) => {
      const step = await lastStep([
        "--entry",
        join(ROOT, "examples/shells", example, module),
        "--domicile",
        ROOT,
        "--cache",
        await mkdtemp(join(tmpdir(), "builder-cache-")),
      ]);
      expect(step).toMatchObject({ package: { permissions: ["programs"] } });
    },
    60_000,
  );

  it("lets a config that runs manganese do what manganese does, and what it lists", async () => {
    const desk = await mkdtemp(join(ROOT, "tools/builder/.desk-"));
    try {
      const entry = join(desk, "domicile.ts");
      await writeFile(
        join(desk, "package.json"),
        '{"name":"my-desk","domicile":{"origins":["https://api.example.com"],"permissions":["dbus"],"sites":{"https://a.example":{"reason":"For mail"}}}}',
      );
      await writeFile(
        entry,
        'import { runManganese } from "@domicile-desktop/manganese";\nexport const Shell = runManganese();\n',
      );
      const child = Bun.spawn(
        [
          "bun",
          join(ROOT, MAIN),
          "--entry",
          entry,
          "--domicile",
          ROOT,
          "--cache",
          await mkdtemp(join(tmpdir(), "builder-cache-")),
          "--confine",
          UNCONFINED,
        ],
        { cwd: ROOT, stdout: "pipe" },
      );
      const steps = await new Response(child.stdout).text();
      const { origins, package: shell } = JSON.parse(
        steps.trim().split("\n").at(-1) ?? "",
      );
      expect(shell.name).toBe("my-desk");
      expect(shell.spec).toBe(desk);
      expect(shell.permissions).toContain("dbus");
      expect(shell.permissions).toContain("signed-in-pages");
      expect(shell.sites.map(({ site }: { site: string }) => site)).toEqual([
        "https://a.example",
      ]);
      expect(origins).toContain("https://api.example.com");
      expect(origins).toContain("https://commons.wikimedia.org");
    } finally {
      await rm(desk, { force: true, recursive: true });
    }
  }, 60_000);

  it("builds a shell by its vite config, and leaves its package.json as it is", async () => {
    const desk = await mkdtemp(join(tmpdir(), "builder-desk-"));
    const manifest = JSON.stringify({
      devDependencies: { greeting: "file:./greeting" },
      name: "desk",
    });
    await mkdir(join(desk, "greeting"));
    await Promise.all(
      Object.entries({
        "greeting/index.js": `export const greeting = "hello";`,
        "greeting/package.json": JSON.stringify({
          main: "index.js",
          name: "greeting",
          version: "1.0.0",
        }),
        "name.ts": `export const name = "desk";`,
        "note.txt": "a note",
        "package.json": manifest,
        "shell.ts": `import { greeting } from "greeting";
          import note from "./note.txt?raw";
          import { name } from "~/name";
          export const Shell = (root) => root.append(greeting, note, name);`,
        "vite.config.mjs": `export default {
          resolve: { alias: { "~": import.meta.dirname } },
        };`,
      }).map(([file, text]) => writeFile(join(desk, file), text)),
    );

    const step = await built(
      join(desk, "shell.ts"),
      await mkdtemp(join(tmpdir(), "builder-cache-")),
    );

    expect(step).toMatchObject({ cached: false, step: "built" });
    expect(await readFile(join(desk, "package.json"), "utf8")).toBe(manifest);
    const module = await readFile(join(step.root, "shell.js"), "utf8");
    expect(module).toContain("hello");
    expect(module).toContain("a note");
  }, 60_000);

  it.each([
    ["an ES module", `{ "type": "module" }`],
    ["CommonJS by its package.json", "{}"],
  ])(
    "builds a shell with a vite config in the sandbox: %s",
    async (_, manifest) => {
      const { code, files, stderr, steps } = await build(
        await viteShell({
          "package.json": manifest,
          "vite.config.ts": `
          import { oak } from "./oak.js";
          const define: Record<string, string> = {
            MODE: JSON.stringify(process.env.NODE_ENV),
          };
          export default { define, plugins: [oak()] };`,
        }),
        true,
      );
      expect({ code, stderr, steps }).toMatchObject({ code: 0, stderr: "" });
      expect(Object.values(files).join("\n")).toMatch(/oak.*production/);
    },
    60_000,
  );

  it("writes the options of a shell that needs its vite config", async () => {
    const { code, files, stderr, steps } = await build(
      await viteShell({
        "bar.css": ".bar { color: tan }",
        "package.json": "{}",
        "shell.ts": `
          import "@/bar.css";
          import { wood } from "@/wood";
          export const options = { wood, name: WOOD };
          export const Shell = () => document.title;`,
        "vite.config.ts": `
          import { oak } from "./oak.js";
          export default {
            plugins: [oak()],
            resolve: { alias: { "@": import.meta.dirname } },
          };`,
        "wood.ts": `export const wood = "ash";`,
      }),
      true,
    );
    expect({ code, stderr, steps }).toMatchObject({ code: 0, stderr: "" });
    expect(
      Object.entries(files).find(([name]) => name.endsWith("options.json")),
    ).toEqual([expect.any(String), `{"wood":"ash","name":"oak"}\n`]);
  }, 60_000);

  it("builds Sass and Less in the sandbox with the shell's own compilers", async () => {
    const { code, files, stderr, steps } = await build(
      await viteShell({
        "a.module.scss": `@import "parts/oak";`,
        "b.less": `@import "parts/ash";`,
        "node_modules/less/index.js": `
          export default {
            FileManager: class {
              loadFile() {}
            },
            render: async (text, { filename, plugins }) => {
              const files = [];
              for (const { install } of plugins) {
                install(undefined, { addFileManager: (it) => files.push(it) });
              }
              const [, name] = /"(.+)"/.exec(text);
              const { contents: css, filename: used } =
                await files[0].loadFile(name, filename.replace(/[^/]+$/, ""));
              return { css, imports: [used] };
            },
          };`,
        "node_modules/less/package.json": `{ "type": "module" }`,
        "node_modules/sass-embedded/index.js": `
          export const compileStringAsync = async (text, { importer, url }) => {
            const [, name] = /"(.+)"/.exec(text);
            const used = await importer.canonicalize(name, { containingUrl: url });
            const { contents: css } = await importer.load(used);
            return { css, loadedUrls: [url, used] };
          };`,
        "node_modules/sass-embedded/package.json": `{ "type": "module" }`,
        "package.json": "{}",
        "parts/_oak.scss": ".oak { background: url('oak.svg') }",
        "parts/ash.less": ".ash { color: tan }",
        "parts/oak.svg": "<svg/>",
        "shell.ts": `
          import styles from "./a.module.scss";
          import "./b.less";
          export const Shell = () => styles.oak;`,
      }),
      true,
    );
    expect({ code, stderr, steps }).toMatchObject({ code: 0, stderr: "" });
    expect(Object.values(files).join("\n")).toMatch(
      /\._oak_\w+{background:url\(.*data:image\/svg.*\.ash{color:tan}/,
    );
  }, 60_000);

  it("says to move a PostCSS config to the vite config, as the sandbox refuses it", async () => {
    const { code, steps } = await build(
      await viteShell({
        "package.json": "{}",
        "postcss.config.js": "module.exports = { plugins: [] };",
      }),
      true,
    );
    expect(code).toBe(1);
    expect(steps).toContain("Move it to `css.postcss` in a vite.config");
  }, 60_000);

  it("serves a shell with a vite config in the sandbox", async () => {
    const modules = await servedModules(
      await viteShell({
        "package.json": "{}",
        "vite.config.ts": `
          import { oak } from "./oak.js";
          export default () => ({ plugins: [oak()] });`,
      }),
      "/shell.ts",
    );
    expect(modules.get("/shell.ts")).toContain("oak");
  }, 60_000);

  it.each([
    ["the entry doesn't parse", "shell.ts", "export const = ;", "shell.ts:1"],
    ["it imports no file", "shell.ts", 'import "./gone";', "./gone"],
    ["its vite config doesn't parse", "vite.config.ts", "{", "vite.config.ts:"],
  ])(
    "waits for a fix, then serves the shell, when %s",
    async (_, broken, text, why) => {
      const entry = await viteShell({ "package.json": "{}", [broken]: text });
      const { child, steps } = await serving(entry);
      try {
        expect(await until(steps, "Waiting for an edit")).toContain(why);

        await writeFile(
          join(dirname(entry), broken),
          "export const Shell = () => 1; export default () => ({});",
        );

        expect(await until(steps, '"serving"')).toContain('"serving"');
      } finally {
        child.kill();
      }
      expect(await child.exited).toBe(0);
    },
    60_000,
  );

  it("stops cleanly while it waits for a fix", async () => {
    const { child, steps } = await serving(
      await viteShell({ "package.json": "{}", "shell.ts": "export const = ;" }),
    );
    await until(steps, "Waiting for an edit");
    child.kill();
    expect(await child.exited).toBe(0);
  }, 60_000);

  it("serves every module of a React shell in the sandbox", async () => {
    const modules = await servedModules(
      await viteShell({
        "bar.tsx": `
          import { useState } from "react";
          export const Bar = () => <b>{useState("a bar")[0]}</b>;`,
        "package.json": "{}",
        "shell.ts": `export { Shell } from "./view";`,
        "view.tsx": `
          import { Bar } from "./bar";
          export const Shell = () => <Bar />;`,
      }),
      "/shell.ts",
    );
    expect(modules.get("/bar.tsx")).toContain("a bar");
    expect([...modules.keys()].join("\n")).toContain("react");
  }, 60_000);

  it("builds from the project's root, with the tools only its devDependencies list", async () => {
    const entry = await viteShell({
      ".env": "VITE_NAME=desk",
      "package.json": JSON.stringify({
        devDependencies: { tool: "file:./tool" },
      }),
      "src/note.txt": "a note",
      "src/shell.ts": `
        import note from "/src/note.txt?raw";
        export const Shell = () => [note, TOOL, import.meta.env.VITE_NAME];`,
      "tool/index.js": `export const tool = "a tool";`,
      "tool/package.json": `{ "name": "tool", "type": "module", "version": "1.0.0" }`,
      "vite.config.js": `
        const tool = "tool";
        export default async () => ({
          define: { TOOL: JSON.stringify((await import(tool)).tool) },
        });`,
    });

    const step = await built(
      join(dirname(entry), "src/shell.ts"),
      await mkdtemp(join(tmpdir(), "builder-cache-")),
    );

    expect(step).toMatchObject({ step: "built" });
    const module = await readFile(join(step.root, "shell.js"), "utf8");
    expect(module).toMatch(/a note.*a tool.*desk/);
  }, 60_000);

  it("builds again after an edit in `public/`", async () => {
    const entry = await viteShell({
      "package.json": "{}",
      "public/pictures/wood.svg": "<svg/>",
    });
    const cache = await mkdtemp(join(tmpdir(), "builder-cache-"));
    const picture = async () => {
      const { cached, root } = await built(entry, cache);
      const text = await readFile(join(root, "pictures/wood.svg"), "utf8");
      return { cached, text };
    };

    expect(await picture()).toEqual({ cached: false, text: "<svg/>" });
    await writeFile(
      join(dirname(entry), "public/pictures/wood.svg"),
      "<svg></svg>",
    );
    expect(await picture()).toEqual({ cached: false, text: "<svg></svg>" });
    expect(await picture()).toMatchObject({ cached: true });
  }, 60_000);

  it.each([
    ["an alias", `import { wood } from "@/wood";`],
    [
      "a glob",
      `const { wood } = import.meta.glob("./src/*.ts", { eager: true })["./src/wood.ts"];`,
    ],
  ])(
    "builds again after an edit to a file reached by %s",
    async (_, reached) => {
      const entry = await viteShell({
        "package.json": "{}",
        "shell.ts": `${reached}\nexport const Shell = () => wood;`,
        "src/wood.ts": `export const wood = "oak";`,
        "vite.config.ts": `
          export default {
            resolve: { alias: { "@": import.meta.dirname + "/src" } },
          };`,
      });
      const cache = await mkdtemp(join(tmpdir(), "builder-cache-"));
      const shell = async () => {
        const { cached, root } = await built(entry, cache);
        return { cached, text: await readFile(join(root, "shell.js"), "utf8") };
      };

      expect(await shell()).toMatchObject({
        cached: false,
        text: expect.stringContaining("oak"),
      });
      expect(await shell()).toMatchObject({ cached: true });
      await writeFile(
        join(dirname(entry), "src/wood.ts"),
        `export const wood = "ash";`,
      );
      expect(await shell()).toMatchObject({
        cached: false,
        text: expect.stringContaining("ash"),
      });
      expect(await shell()).toMatchObject({
        cached: true,
        text: expect.stringContaining("ash"),
      });
    },
    60_000,
  );

  it.each([
    [
      "a tsconfig path",
      {
        "domicile.ts": `import "node:process";
          export { idle } from "@/idle";`,
        "tsconfig.json": `{ "compilerOptions": { "paths": { "@/*": ["./*"] } } }`,
      },
      "idle.ts",
    ],
    [
      'an import of "."',
      {
        "domicile.ts": `export { idle } from "./parts/all";`,
        "parts/all.ts": `export { idle } from ".";`,
      },
      "parts/index.ts",
    ],
  ])(
    "evaluates a config again after an edit to a file reached by %s",
    async (_, files, edited) => {
      const directory = dirname(
        await viteShell({
          ...files,
          [edited]: "export const idle = { blank_after_seconds: 60 };",
        }),
      );
      const cache = await mkdtemp(join(tmpdir(), "builder-cache-"));
      const idle = async () => {
        const { cached, config } = await lastStep([
          "--evaluate",
          join(directory, "domicile.ts"),
          "--domicile",
          ROOT,
          "--cache",
          cache,
        ]);
        return { cached, ...JSON.parse(await readFile(config, "utf8")).idle };
      };

      expect(await idle()).toEqual({ blank_after_seconds: 60, cached: false });
      expect(await idle()).toEqual({ blank_after_seconds: 60, cached: true });
      await writeFile(
        join(directory, edited),
        "export const idle = { blank_after_seconds: 600 };",
      );
      expect(await idle()).toEqual({ blank_after_seconds: 600, cached: false });
    },
    60_000,
  );

  it("builds again after a glob matches a new file beside another", async () => {
    const entry = await viteShell({
      "package.json": "{}",
      "shell.ts": `
        const woods = import.meta.glob("./src/*.ts", { eager: true });
        export const Shell = () => woods;`,
      "src/oak.ts": `export const wood = "oak";`,
    });
    const cache = await mkdtemp(join(tmpdir(), "builder-cache-"));

    expect(await built(entry, cache)).toMatchObject({ cached: false });
    await writeFile(
      join(dirname(entry), "src/ash.ts"),
      `export const wood = "ash";`,
    );
    const { cached, root } = await built(entry, cache);
    expect(cached).toBe(false);
    expect(await readFile(join(root, "shell.js"), "utf8")).toContain("ash");
  }, 60_000);

  // As home-manager links a config's directory, to a new one for each version.
  it("builds again after the project is linked to another directory", async () => {
    const version = async (wood: string) =>
      dirname(
        await viteShell({
          "package.json": "{}",
          "shell.ts": `import { wood } from "@/wood";
            export const Shell = () => wood;`,
          "vite.config.ts": `export default {
            resolve: { alias: { "@": import.meta.dirname } },
          };`,
          "wood.ts": `export const wood = "${wood}";`,
        }),
      );
    const scratch = await mkdtemp(join(tmpdir(), "builder-linked-"));
    const desk = join(scratch, "desk");
    const entry = join(desk, "shell.ts");
    const cache = join(scratch, "cache");

    await symlink(await version("oak"), desk);
    expect(await built(entry, cache)).toMatchObject({ cached: false });
    await rm(desk);
    await symlink(await version("ash"), desk);
    const { cached, root } = await built(entry, cache);
    expect(cached).toBe(false);
    expect(await readFile(join(root, "shell.js"), "utf8")).toContain("ash");
  }, 60_000);

  it("says which .env file sets NODE_ENV", async () => {
    const entry = await viteShell({
      ".env": "NODE_ENV=production",
      "package.json": "{}",
    });

    expect(
      await built(entry, await mkdtemp(join(tmpdir(), "builder-cache-"))),
    ).toMatchObject({
      step: "failed",
      why: expect.stringContaining(".env sets NODE_ENV"),
    });
  }, 60_000);

  it("builds a package with what it ships, not its own devDependencies", async () => {
    const shell = await viteShell({
      "package/main.js": `export const Shell = () => "a package";`,
      "package/package.json": JSON.stringify({
        dependencies: {},
        devDependencies: { "not-published": "workspace:*" },
        main: "main.js",
        name: "a-shell",
        version: "1.0.0",
      }),
    });
    const packed = join(dirname(shell), "a-shell.tgz");
    await Bun.$`tar -czf ${packed} -C ${dirname(shell)} package`;

    const step = await lastStep([
      "--package",
      packed,
      "--pins",
      join(dirname(shell), "pins"),
      "--domicile",
      ROOT,
      "--cache",
      await mkdtemp(join(tmpdir(), "builder-cache-")),
    ]);

    expect(step).toMatchObject({ step: "built" });
  }, 60_000);

  it("builds again after an upgrade in place", async () => {
    const libexec = await mkdtemp(join(tmpdir(), "builder-install-"));
    const config = join(libexec, "desk", "domicile.ts");
    const version = join(libexec, "version");
    await mkdir(join(libexec, "workspace"));
    await mkdir(join(libexec, "desk"));
    await writeFile(config, "export const displays = [];\n");
    await writeFile(version, "domicile 1.3.1\ncommit   aaaa\n");
    expect(await evaluated(libexec, config)).toMatchObject({
      cached: false,
      step: "evaluated",
    });
    expect(await evaluated(libexec, config)).toMatchObject({
      cached: true,
      step: "evaluated",
    });
    await writeFile(version, "domicile 1.3.1\ncommit   bbbb\n");
    expect(await evaluated(libexec, config)).toMatchObject({
      cached: false,
      step: "evaluated",
    });
  });

  it("says whether a config exports a shell", async () => {
    const libexec = await mkdtemp(join(tmpdir(), "builder-install-"));
    const config = join(libexec, "domicile.ts");
    await mkdir(join(libexec, "workspace"));
    await writeFile(config, "export const displays = [];\n");
    for (const cached of [false, true]) {
      expect(await evaluated(libexec, config)).toMatchObject({
        cached,
        shell: false,
      });
    }
    await writeFile(config, "export const Shell = () => undefined;\n");
    for (const cached of [false, true]) {
      expect(await evaluated(libexec, config)).toMatchObject({
        cached,
        shell: true,
      });
    }
  });

  it("never serves a build that failed partway from its cache", async () => {
    const desk = await mkdtemp(join(tmpdir(), "builder-desk-"));
    const entry = join(desk, "shell.ts");
    const cache = join(desk, "cache");
    await writeFile(
      entry,
      `export const options = (() => { throw new Error("no options"); })();
       export const Shell = () => undefined;`,
    );
    const failed = { step: "failed", why: "no options" };
    expect(await built(entry, cache)).toEqual(failed);
    expect(await built(entry, cache)).toEqual(failed);
    expect(await readdir(cache)).toEqual([]);
  }, 60_000);

  it("leaves no temporary files", async () => {
    const desk = await mkdtemp(join(tmpdir(), "builder-desk-"));
    const config = join(desk, "domicile.ts");
    const scratch = join(desk, "scratch");
    await mkdir(scratch);
    await writeFile(
      config,
      `export const displays = [];
       export const options = {};
       export const Shell = () => undefined;`,
    );
    const cache = join(desk, "cache");
    expect(
      await lastStep(
        ["--evaluate", config, "--domicile", ROOT, "--cache", cache],
        scratch,
      ),
    ).toMatchObject({ step: "evaluated" });
    expect(await built(config, cache, scratch)).toMatchObject({
      step: "built",
    });
    expect(await readdir(scratch)).toEqual([]);
  }, 60_000);
});
