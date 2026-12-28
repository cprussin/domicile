import { describe, expect, it } from "bun:test";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const PACKAGE = path.resolve(import.meta.dir, "..");

const scratch = () => mkdtempSync(path.join(tmpdir(), "create-shell-"));

const run = (cwd: string, command: readonly string[]) => {
  const { exitCode, stderr, stdout } = Bun.spawnSync(["bun", ...command], {
    cwd,
  });
  return { code: exitCode, stderr: String(stderr), stdout: String(stdout) };
};

const create = (cwd: string, ...args: readonly string[]) =>
  run(cwd, [path.join(PACKAGE, "src/main.ts"), ...args]);

/** Lays out `node_modules` as an install does, with this checkout's SDK. */
const install = (project: string): void => {
  const SCOPE = "@domicile-desktop";
  const modules = path.join(project, "node_modules");
  const sdk = path.resolve(PACKAGE, "..");
  for (const [directory, name] of Object.entries({
    core: "sdk",
    react: "sdk-react",
    vite: "sdk-vite",
  })) {
    cpSync(path.join(sdk, directory), path.join(modules, SCOPE, name), {
      filter: (source) => path.basename(source) !== "node_modules",
      recursive: true,
    });
  }
  for (const from of [
    PACKAGE,
    path.join(sdk, "core"),
    path.join(sdk, "react"),
    path.join(sdk, "vite"),
  ]) {
    for (const name of dependenciesIn(path.join(from, "node_modules"))) {
      const link = path.join(modules, name);
      if (!name.startsWith(SCOPE) && !existsSync(link)) {
        mkdirSync(path.dirname(link), { recursive: true });
        symlinkSync(realpathSync(path.join(from, "node_modules", name)), link);
      }
    }
  }
  symlinkSync(
    path.join(PACKAGE, "node_modules/.bin"),
    path.join(modules, ".bin"),
  );
};

/** The packages linked in the `node_modules` at `modules`, by name. */
const dependenciesIn = (modules: string): readonly string[] =>
  readdirSync(modules)
    .filter((name) => !name.startsWith("."))
    .flatMap((name) =>
      name.startsWith("@")
        ? readdirSync(path.join(modules, name)).map((one) => `${name}/${one}`)
        : [name],
    );

const nameIn = (project: string): unknown =>
  JSON.parse(readFileSync(path.join(project, "package.json"), "utf8")).name;

describe("create-shell", () => {
  it.each([
    { args: ["desk"], entry: "index.tsx" },
    { args: ["desk", "--no-react"], entry: "index.ts" },
  ])(
    "starts a project that type-checks and builds: $args",
    ({ args, entry }) => {
      const cwd = scratch();
      const created = create(cwd, ...args);
      expect(created).toMatchObject({ code: 0, stderr: "" });
      expect(created.stdout).toContain("cd desk");

      const project = path.join(cwd, "desk");
      expect(readdirSync(path.join(project, "src")).sort()).toEqual([
        entry,
        "options.ts",
        "style.css",
      ]);
      install(project);
      expect(run(project, ["--bun", "run", "check"])).toMatchObject({
        code: 0,
      });
      expect(run(project, ["--bun", "run", "build"])).toMatchObject({
        code: 0,
      });
      const { domicile } = JSON.parse(
        readFileSync(path.join(project, "package.json"), "utf8"),
      );
      expect(readFileSync(path.join(project, domicile.shell), "utf8")).toMatch(
        /as Shell\b/,
      );
      expect(existsSync(path.join(project, "dist/options.json"))).toBe(true);
    },
    120_000,
  );

  it("starts in a directory that holds only a git repository", () => {
    const cwd = path.join(scratch(), "My Desktop!");
    mkdirSync(path.join(cwd, ".git"), { recursive: true });
    expect(create(cwd, ".")).toMatchObject({ code: 0, stderr: "" });
    expect(nameIn(cwd)).toBe("my-desktop");
  });

  it("writes nothing over a directory with files", () => {
    const cwd = scratch();
    mkdirSync(path.join(cwd, "desk"));
    writeFileSync(path.join(cwd, "desk", "notes.txt"), "mine");
    const { code, stderr } = create(cwd, "desk");
    expect({ code, stderr }).toEqual({
      code: 1,
      stderr: "desk isn't empty. Name a new directory.\n",
    });
    expect(readdirSync(path.join(cwd, "desk"))).toEqual(["notes.txt"]);
  });

  it.each([[[]], [["a", "b"]], [["a", "--vue"]]])(
    "says how to use it when given %p",
    (args) => {
      const cwd = scratch();
      expect(create(cwd, ...args)).toMatchObject({
        code: 2,
        stderr: expect.stringContaining(
          "bun create @domicile-desktop/shell <directory>",
        ),
      });
      expect(readdirSync(cwd)).toEqual([]);
    },
  );
});
