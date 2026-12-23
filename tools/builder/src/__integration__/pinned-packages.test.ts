import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { env } from "node:process";

import { z } from "zod";

import { startRegistry } from "./registry.fixture";

const ROOT = path.join(import.meta.dir, "../../../..");
const UNCONFINED = path.join(import.meta.dir, "../../fixtures/unconfined");

const step = z.looseObject({
  module: z.string().optional(),
  root: z.string().optional(),
  step: z.string(),
});

let home: string;
let registry: ReturnType<typeof startRegistry>;

beforeEach(async () => {
  home = await mkdtemp(path.join(tmpdir(), "pins-"));
  registry = startRegistry();
});

afterEach(async () => {
  await registry.stop();
  await rm(home, { force: true, recursive: true });
});

/** Builds `spec` for the user whose home is `home`, and returns the last step. */
const built = async (spec: string) => {
  const child = Bun.spawn(
    [
      "bun",
      path.join(ROOT, "tools/builder/src/main.ts"),
      "--package",
      spec,
      "--domicile",
      ROOT,
      "--cache",
      path.join(home, "cache"),
      "--pins",
      path.join(home, "pins"),
      "--confine",
      UNCONFINED,
    ],
    {
      cwd: home,
      env: {
        ...env,
        BUN_CONFIG_REGISTRY: registry.url,
        HOME: home,
        NO_PROXY: "127.0.0.1",
      },
      stdout: "pipe",
    },
  );
  const out = await new Response(child.stdout).text();
  return step.parse(JSON.parse(out.trim().split("\n").at(-1) ?? ""));
};

/** The shell module the build of `spec` serves. */
const moduleOf = async (spec: string): Promise<string> => {
  const last = await built(spec);
  expect(last).toMatchObject({ step: "built" });
  return readFile(path.join(last.root ?? "", last.module ?? ""), "utf8");
};

const clearCache = () =>
  rm(path.join(home, "cache"), { force: true, recursive: true });

const publishPrebuilt = (version: string) =>
  registry.publish({
    files: { "dist/shell.js": `// shell ${version}` },
    manifest: { domicile: { shell: "dist/shell.js" } },
    name: "oak",
    version,
  });

describe("a shell installed as a package", () => {
  it("stays at its version once the cache is cleared", async () => {
    await publishPrebuilt("1.0.0");
    expect(await moduleOf("oak")).toBe("// shell 1.0.0");
    await publishPrebuilt("1.1.0");
    await clearCache();
    expect(await moduleOf("oak")).toBe("// shell 1.0.0");
  }, 60_000);

  it("keeps the versions of every package its build bundles", async () => {
    const publish = (name: string, version: string) =>
      registry.publish({
        files: { "index.js": `export const ${name} = "${name} ${version}";` },
        name,
        version,
      });
    await publish("listed", "1.0.0");
    await publish("unlisted", "1.0.0");
    await registry.publish({
      files: {
        "index.js": `
          import { listed } from "listed";
          import { unlisted } from "unlisted";
          export const Shell = () => listed + unlisted;
        `,
      },
      manifest: { dependencies: { listed: "^1.0.0" }, main: "index.js" },
      name: "elm",
      version: "1.0.0",
    });
    const first = await moduleOf("elm");
    expect(first).toContain("listed 1.0.0");
    expect(first).toContain("unlisted 1.0.0");
    await publish("listed", "1.1.0");
    await publish("unlisted", "1.1.0");
    await clearCache();
    expect(await moduleOf("elm")).toBe(first);
  }, 60_000);

  it("adds a package only its build config uses at the version it lists", async () => {
    const publish = (version: string) =>
      registry.publish({
        files: {
          "index.js": `export const plugin = { name: "p", transform: (code) => code.replace("PLUGIN", "plugin ${version}") };`,
        },
        manifest: { type: "module" },
        name: "plugin",
        version,
      });
    await publish("1.0.0");
    await publish("2.0.0");
    await registry.publish({
      files: {
        "index.js": `export const Shell = () => "PLUGIN";`,
        "vite.config.js": `import { plugin } from "plugin"; export default { plugins: [plugin] };`,
      },
      manifest: {
        devDependencies: { plugin: "^1.0.0" },
        main: "index.js",
        type: "module",
      },
      name: "fir",
      version: "1.0.0",
    });
    expect(await moduleOf("fir")).toContain("plugin 1.0.0");
  }, 60_000);

  it("pins one installed before there were pins at the version it has", async () => {
    await publishPrebuilt("1.0.0");
    await moduleOf("oak");
    await rm(path.join(home, "pins"), { recursive: true });
    await publishPrebuilt("1.1.0");
    await moduleOf("oak");
    await clearCache();
    expect(await moduleOf("oak")).toBe("// shell 1.0.0");
  }, 60_000);

  it("isn't pinned at a version that never built", async () => {
    await registry.publish({
      files: { "index.js": "not a module" },
      manifest: { main: "index.js" },
      name: "oak",
      version: "1.0.0",
    });
    expect(await built("oak")).toMatchObject({ step: "failed" });
    await publishPrebuilt("1.1.0");
    expect(await moduleOf("oak")).toBe("// shell 1.1.0");
  }, 60_000);

  it("leaves no half-made install", async () => {
    expect(await built("missing")).toMatchObject({ step: "failed" });
    expect(await readdir(path.join(home, "cache", "packages"))).toEqual([]);
  }, 60_000);
});
