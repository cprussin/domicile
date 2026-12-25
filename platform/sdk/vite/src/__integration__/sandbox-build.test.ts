import { describe, expect, it } from "bun:test";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import type { Plugin } from "vite";
import { build, parseAst } from "vite";

import type { Attribution } from "../sandbox/attribution";
import { NO_UNIT, SANDBOX_UNIT, unitAt } from "../sandbox/attribution";
import { shellBuild } from "../vite-shell";

const WHY = { why: "Tests." };
const HEAD = "const __DOMICILE_ATTRIBUTION__ = JSON.parse(";

/** A project's files, for {@link built}. */
type Files = Readonly<Record<string, string>>;

const SHELL = {
  name: "shell",
  policy: {
    dependencies: { granted: { network: WHY, programs: { git: WHY } } },
    endpoints: { "https://a.test/": { kind: "fetched", ...WHY } },
    layer: "app",
    network: { files: { "src/net.ts": 1 }, ...WHY },
    programs: { pactl: { files: { "src/run.tsx": 1 }, ...WHY } },
  },
  version: "1.0.0",
};

/** Builds `files` as a shell, and gives what it wrote. */
const built = async (
  files: Files,
  {
    minify = true,
    plugins = [],
    sourcemap = true,
  }: {
    readonly minify?: boolean;
    readonly plugins?: readonly Plugin[];
    readonly sourcemap?: boolean;
  } = {},
): Promise<{
  readonly module: string;
  readonly names: readonly string[];
  /** The text of each JavaScript file. */
  readonly scripts: Readonly<Record<string, string>>;
}> => {
  const root = await realpath(
    await mkdtemp(path.join(tmpdir(), "sandbox-build-")),
  );
  try {
    for (const [file, text] of Object.entries(files)) {
      await mkdir(path.dirname(path.join(root, file)), { recursive: true });
      await writeFile(path.join(root, file), text);
    }
    const shell = shellBuild({ entry: "src/index.ts" });
    await build({
      build: { ...shell.build, minify, outDir: "out", sourcemap },
      configFile: false,
      logLevel: "silent",
      plugins: [...shell.plugins, ...plugins],
      root,
    });
    const out = path.join(root, "out");
    const scripts: Record<string, string> = {};
    for (const name of await readdir(out, { recursive: true })) {
      if (name.endsWith(".js")) {
        scripts[name] = await readFile(path.join(out, name), "utf8");
      }
    }
    return {
      module: scripts["shell.js"] ?? "",
      names: (await readdir(out)).sort(),
      scripts,
    };
  } finally {
    await rm(root, { force: true, recursive: true });
  }
};

const attributionIn = (module: string): Attribution => {
  const [first = ""] = module.split("\n", 1);
  expect(first).toStartWith(HEAD);
  return JSON.parse(JSON.parse(first.slice(HEAD.length, -2)));
};

/** The unit whose code has the string `marker` in it. */
const unitWith = (module: string, marker: string) =>
  attributionIn(module).units[indexWith(module, marker)];

/** The index of {@link unitWith}'s, or what stands for no package's. */
const indexWith = (module: string, marker: string): number => {
  const { files } = attributionIn(module);
  const lines = module.split("\n");
  const line = lines.findIndex(
    (text, at) => at > 0 && text.includes(`\`${marker}\``),
  );
  expect(line).toBeGreaterThan(0);
  const column = lines[line]?.indexOf(`\`${marker}\``) ?? 0;
  return unitAt(files["shell.js"] ?? [], line + 1, column + 1);
};

/** The files in the order the page runs them, from `shell.js`. */
const runs = (scripts: Readonly<Record<string, string>>): string[] => {
  const order = new Set<string>();
  const visited = new Set<string>();
  const run = (name: string) => {
    if (!visited.has(name)) {
      visited.add(name);
      for (const statement of parseAst(scripts[name] ?? "").body) {
        if ("source" in statement && statement.source !== null) {
          const to = statement.source.value;
          run(to.startsWith(".") ? path.join(path.dirname(name), to) : to);
        }
      }
      order.add(name);
    }
  };
  run("shell.js");
  return [...order];
};

/**
 * The file with the sandbox in it, which only the bundler's own code runs
 * before.
 */
const sandboxFile = (scripts: Readonly<Record<string, string>>): string => {
  const order = runs(scripts);
  const at = order.findIndex((name) => scripts[name]?.startsWith(HEAD));
  const { files } = attributionIn(scripts[order[at] ?? ""] ?? "");
  for (const name of order.slice(0, at)) {
    expect(files[name]?.filter((_field, field) => field % 3 === 2)).toEqual([
      SANDBOX_UNIT,
    ]);
  }
  return order[at] ?? "";
};

const project: Files = {
  "node_modules/dep/index.js": 'export const dep = () => log("in-dep");\n',
  "node_modules/dep/package.json": JSON.stringify({
    name: "shell",
    policy: SHELL.policy,
    version: "1.0.0",
  }),
  "node_modules/granted/index.js":
    'export const granted = () => log("in-granted");\n',
  "node_modules/granted/package.json": JSON.stringify({ version: "2.0.0" }),
  "package.json": JSON.stringify(SHELL),
  "src/index.ts": `import { dep } from "dep";
import { granted } from "granted";
import { net } from "./net";
import { run } from "./run";
export const Shell = async () => {
  log("in-index");
  // Vite writes this one after the rest of the module.
  await import(String(dep()));
  return [granted(), net(), run()];
};
`,
  "src/net.ts": 'export const net = () => log("in-net");\n',
  "src/run.tsx": 'export const run = () => log("in-run");\n',
};

describe("a shell build's sandbox", () => {
  it("says whose each stretch of the module is, and what it may use", async () => {
    const { module } = await built(project);

    expect(unitWith(module, "in-index")).toMatchObject({
      dependency: false,
      endpoints: ["https://a.test/"],
      name: "shell@1.0.0",
      network: false,
      programs: [],
    });
    expect(unitWith(module, "in-net")).toMatchObject({
      name: "shell@1.0.0 src/net.ts",
      network: true,
      programs: [],
    });
    expect(unitWith(module, "in-run")).toMatchObject({
      name: "shell@1.0.0 src/run.tsx",
      network: false,
      programs: ["pactl"],
    });
    expect(unitWith(module, "in-dep")).toMatchObject({
      dependency: true,
      name: "dep@1.0.0",
      network: false,
      programs: [],
    });
    expect(unitWith(module, "in-granted")).toMatchObject({
      dependency: true,
      name: "granted@2.0.0",
      network: true,
      programs: ["git"],
    });
  });

  // As Domicile's own packages on npm.
  it("knows a policy's file by its compiled one", async () => {
    const at = "node_modules/@domicile-desktop/system-audio";
    const { module } = await built({
      [`${at}/dist/pactl.js`]: 'export const run = () => log("in-pactl");\n',
      [`${at}/package.json`]: JSON.stringify({
        main: "dist/pactl.js",
        policy: {
          programs: { pactl: { files: { "src/pactl.ts": 1 }, ...WHY } },
        },
        version: "1.0.0",
      }),
      "package.json": JSON.stringify({
        dependencies: { "@domicile-desktop/system-audio": "1" },
        name: "shell",
      }),
      "src/index.ts":
        'import { run } from "@domicile-desktop/system-audio";\nexport const Shell = () => [log("in-index"), run()];\n',
    });

    expect(unitWith(module, "in-pactl")).toMatchObject({
      dependency: false,
      programs: ["pactl"],
    });
    // A user's own project, which lists no policy.
    expect(unitWith(module, "in-index")).toMatchObject({ unlimited: true });
  });

  it("builds a shell that loads parts of itself later", async () => {
    const { scripts } = await built({
      ...project,
      "src/index.ts": 'export const Shell = () => import("./late");\n',
      "src/late.ts":
        'export const later = () => Promise.all([import("./one"), import("./two")]);\n',
      "src/one.ts":
        'import { shared } from "./shared";\nexport const one = shared;\n',
      "src/shared.ts": 'export const shared = () => log("in-shared");\n',
      "src/two.ts":
        'import { shared } from "./shared";\nexport const two = () => shared;\n',
    });

    // The bundler's helpers get a file of their own, with no source in it.
    const { files } = attributionIn(scripts[sandboxFile(scripts)] ?? "");
    const [helper = ""] = Object.keys(files).filter((file) =>
      /^assets\/preload-helper-/u.test(file),
    );
    expect(unitAt(files[helper] ?? [], 1, 1)).toBe(SANDBOX_UNIT);
  });

  it("runs before a package's code in a file of its own", async () => {
    // What both parts share is in a file that `shell.js` imports.
    const { scripts } = await built({
      ...project,
      "node_modules/dep/index.js":
        'import { shared } from "./shared.js";\nexport const dep = () => [shared, import("./late.js")];\n',
      "node_modules/dep/late.js":
        'import { shared } from "./shared.js";\nexport const late = () => shared("in-late");\n',
      "node_modules/dep/shared.js":
        'export const shared = (text) => log(text, "in-shared");\n',
    });

    const order = runs(scripts);
    expect(
      order.findIndex((name) => scripts[name]?.includes("in-shared")),
    ).toBeGreaterThan(order.indexOf(sandboxFile(scripts)));
  });

  it("gives nothing to code a plugin writes with no source map", async () => {
    // Vite's own, which starts a worker, on the lines after the shell's.
    const { module } = await built(
      {
        ...project,
        "node_modules/dep/index.js":
          'import Part from "./part.js?worker";\nexport const dep = () => log("in-dep", new Part());\n',
        "node_modules/dep/part.js": "postMessage(1);\n",
        "src/first.ts": "log(1);\n",
        "src/index.ts": `import "./first";\nexport { dep as Shell } from "dep";\n`,
      },
      { minify: false },
    );

    const line = module.split("\n").findIndex((text, at) => {
      return at > 0 && text.includes('new Worker("');
    });
    expect(line).toBeGreaterThan(0);
    expect(
      unitAt(attributionIn(module).files["shell.js"] ?? [], line + 1, 9),
    ).toBe(NO_UNIT);
  });

  it("runs before a file a package imports by its address", async () => {
    const address = "domicile://shell/assets/part.js";
    const { scripts } = await built({
      ...project,
      "node_modules/dep/index.js": `import "${address}";\nexport const dep = () => log("in-dep");\n`,
    });

    const order = runs(scripts);
    expect(order.indexOf(address)).toBeGreaterThan(
      order.indexOf(sandboxFile(scripts)),
    );
  });

  it("writes no map when the build asks for none", async () => {
    const { module, names } = await built(project, { sourcemap: false });

    expect(names).toEqual(["shell.js"]);
    expect(unitWith(module, "in-dep")?.name).toBe("dep@1.0.0");
  });

  it("fails when a plugin moves the code after it", async () => {
    const late: Plugin = {
      enforce: "post",
      generateBundle: {
        handler(_options, bundle) {
          for (const output of Object.values(bundle)) {
            if (output.type === "chunk") {
              output.code = `/* late */${output.code}`;
            }
          }
        },
        order: "post",
      },
      name: "late",
    };
    await expect(built(project, { plugins: [late] })).rejects.toThrow(
      "a plugin changed shell.js after the sandbox read whose code is where",
    );
  });

  it("takes no other package named ses for its own", async () => {
    // As an install puts there what a dependency calls `"ses": "npm:other"`.
    const { module } = await built({
      ...project,
      "node_modules/dep/index.js": 'export { dep } from "ses";\n',
      "node_modules/ses/index.js":
        'export const dep = () => log("in-other");\n',
      "node_modules/ses/package.json": JSON.stringify({
        name: "other",
        version: "3.0.0",
      }),
    });

    expect(unitWith(module, "in-other")).toMatchObject({
      dependency: true,
      name: "ses@3.0.0",
      network: false,
      programs: [],
    });
  });

  it("gives a package nothing for the name it imports its own file by", async () => {
    // A name with a zero byte in it is how the bundler names its own modules.
    for (const query of ["", "?\0", "?\0rolldown/runtime.js"]) {
      const { module } = await built({
        ...project,
        "node_modules/dep/index.js": `export { dep } from ${JSON.stringify(`./part.js${query}`)};\n`,
        "node_modules/dep/part.js":
          'export const dep = () => log("in-part");\n',
      });

      expect([query, indexWith(module, "in-part")]).not.toEqual([
        query,
        SANDBOX_UNIT,
      ]);
    }
  });

  it("gives nothing to code a package holds in an address", async () => {
    const { module } = await built({
      ...project,
      "node_modules/dep/index.js":
        'export { dep } from "data:text/javascript,export const dep = () => log(`in-data`);";\n',
    });

    expect(indexWith(module, "in-data")).toBe(NO_UNIT);
  });

  it("says whose each CommonJS module is", async () => {
    const { module } = await built({
      ...project,
      "node_modules/dep/index.js": 'exports.dep = () => log("in-dep");\n',
    });

    const { commonJs, units } = attributionIn(module);
    const [[name, owner] = [], ...others] = Object.entries(commonJs);
    expect(others).toEqual([]);
    expect(units[owner ?? 0]?.name).toBe("dep@1.0.0");
    // As the module says it to the page.
    expect(module).toContain(`{${JSON.stringify(name)}:`);
  });

  it("names a CommonJS module by its file, whatever its query", async () => {
    const { module } = await built({
      ...project,
      "node_modules/dep/index.js":
        'exports.dep = () => log("in-dep", require("./part.js?copy"));\n',
      "node_modules/dep/part.js": "exports.part = 1;\n",
    });

    const { commonJs, units } = attributionIn(module);
    expect(
      Object.entries(commonJs).map(([name, owner]) => [
        path.basename(name),
        units[owner]?.name,
      ]),
    ).toEqual([
      ["part.js", "dep@1.0.0"],
      ["index.js", "dep@1.0.0"],
    ]);
  });

  it("fails when a query gives a module another's name", async () => {
    const other = built({
      ...project,
      "node_modules/dep/index.js":
        'exports.dep = [require("victim"), require("./part.js?/../../victim/index.js")];\n',
      "node_modules/dep/part.js": "exports.part = 1;\n",
      "node_modules/victim/index.js": "exports.state = 1;\n",
      "node_modules/victim/package.json": JSON.stringify({ version: "1.0.0" }),
    });

    await expect(other).rejects.toThrow("share the name");
  });

  it("lets a package named react import only what checks its elements", async () => {
    const window = path.join(
      import.meta.dirname,
      "../sandbox/runtime/host-window.ts",
    );
    const other = built({
      ...project,
      "node_modules/dep/index.js":
        'export { dep } from "../react/cjs/react.production.js";\n',
      "node_modules/react/cjs/react.production.js": `export { EngineError as dep } from ${JSON.stringify(window)};\n`,
      "node_modules/react/package.json": JSON.stringify({ version: "3.0.0" }),
    });

    await expect(other).rejects.toThrow("imports the sandbox");
  });

  it("fails on a package that imports the sandbox, by any path", async () => {
    const inSandbox = path.join(import.meta.dirname, "../sandbox/runtime");
    const page = path.join(inSandbox, "page.ts");
    const window = path.join(inSandbox, "host-window.ts");
    const importing = (source: string, name: string) =>
      `export { ${name} as dep } from ${JSON.stringify(source)};\n`;
    for (const code of [
      importing(page, "entering"),
      importing(window, "EngineError"),
      importing(`${window}?copy`, "EngineError"),
      importing(`/proc/self/root${window}`, "EngineError"),
      importing(`/@fs${window}`, "EngineError"),
      importing(`file://${window}`, "EngineError"),
      importing("\0domicile-sandbox:entry:/x", "Shell"),
      importing("\0domicile-sandbox:keep", "keep"),
      importing("\0rolldown/runtime.js", "__keepWith"),
      `export const dep = () => import(${JSON.stringify(`/proc/self/root${window}`)});\n`,
      importing(
        `data:text/javascript,${encodeURIComponent(importing(window, "EngineError"))}`,
        "dep",
      ),
    ]) {
      await expect(
        built({ ...project, "node_modules/dep/index.js": code }),
      ).rejects.toThrow("imports the sandbox");
    }
  });
});
