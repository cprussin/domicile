import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { startRegistry } from "./registry.fixture";
import { runBuilder, startBuilder, stepsIn } from "./run-builder.fixture";

let home: string;
let registry: ReturnType<typeof startRegistry>;

beforeEach(async () => {
  home = await mkdtemp(path.join(tmpdir(), "updates-"));
  registry = startRegistry();
});

afterEach(async () => {
  await registry.stop();
  await rm(home, { force: true, recursive: true });
});

const run = (args: readonly string[], stdin?: string) =>
  runBuilder({ home, registry: registry.url }, args, stdin);

const update = (shell: string, stdin?: string, wait: readonly string[] = []) =>
  run(["--update", shell, ...wait], stdin);

const WAIT = ["--min-release-age", "7"];

const publish = (version: string, age = 0) =>
  registry.publish({
    age,
    files: { "dist/shell.js": `// shell ${version}\n` },
    manifest: { domicile: { shell: "dist/shell.js" } },
    name: "oak",
    version,
  });

/** The version of oak that runs. */
const running = async (): Promise<string> => {
  const last = (await run(["--package", "oak"])).at(-1);
  const module = await readFile(
    path.join(last?.root ?? "", "shell.js"),
    "utf8",
  );
  return module.trim().replace("// shell ", "");
};

/** What unfinished steps left in the cache. */
const scratches = async () =>
  (await readdir(path.join(home, "cache"))).filter((name) =>
    name.startsWith("step-"),
  );

describe("updating a shell", () => {
  it("downloads each version to one place, which it uses again", async () => {
    await publish("1.0.0");
    await running();
    await publish("1.1.0");
    await update("oak", "accept");
    expect(await running()).toBe("1.1.0");
    expect(await readdir(path.join(home, "cache", "install"))).toHaveLength(1);
  });

  it("shows what changed, and switches once the user agrees", async () => {
    await publish("1.0.0");
    expect(await running()).toBe("1.0.0");
    await registry.publish({ files: {}, name: "ms", version: "2.0.0" });
    await registry.publish({
      age: 3,
      files: { "dist/shell.js": "// shell 1.1.0\n" },
      manifest: {
        dependencies: { ms: "^2.0.0" },
        domicile: { shell: "dist/shell.js" },
      },
      name: "oak",
      version: "1.1.0",
    });
    const steps = await update("oak", "accept");
    expect(steps.at(-2)).toEqual({
      changes: expect.stringMatching(/\.diff$/),
      files: {
        packages: { added: 1, changed: 1, removed: 0 },
        shell: { added: 2, changed: 2, removed: 2 },
      },
      from: "1.0.0",
      name: "oak",
      packages: [{ from: [], name: "ms", to: ["2.0.0"] }],
      published: expect.stringContaining("3 days ago"),
      publisher: { change: "unknown" },
      spec: "oak",
      step: "update",
      to: "1.1.0",
      unreadable: [],
    });
    expect(steps.at(-1)).toMatchObject({ step: "updated" });
    expect(await running()).toBe("1.1.0");
    await rm(path.join(home, "cache"), { recursive: true });
    expect(await running()).toBe("1.1.0");
  }, 60_000);

  it("shows its packages' files wherever the user's bun puts packages", async () => {
    await writeFile(
      path.join(home, ".bunfig.toml"),
      '[install]\nlinker = "isolated"\n',
    );
    const publishPackage = (name: string, version: string) =>
      registry.publish({
        files: { "index.js": `export const ${name} = "${version}";\n` },
        name,
        version,
      });
    const publishAll = async (version: string) => {
      await publishPackage("listed", version);
      await publishPackage("unlisted", version);
      await registry.publish({
        files: {
          "index.js": `
            export { listed } from "listed";
            export { unlisted } from "unlisted";
          `,
        },
        manifest: { dependencies: { listed: version }, main: "index.js" },
        name: "oak",
        version,
      });
    };
    await publishAll("1.0.0");
    await run(["--package", "oak"]);
    // Bun doesn't look for a newer unlisted one again this soon.
    await publishAll("1.1.0");
    expect((await update("oak")).at(-2)).toMatchObject({
      files: { packages: { changed: 2 }, shell: { changed: 1 } },
      packages: [{ from: ["1.0.0"], name: "listed", to: ["1.1.0"] }],
      step: "update",
    });
  }, 60_000);

  it("leaves the files a running desktop serves", async () => {
    await publish("1.0.0");
    const before = (await run(["--package", "oak"])).at(-1)?.root ?? "";
    await publish("1.1.0");
    await update("oak", "accept");
    expect(await running()).toBe("1.1.0");
    expect(await readFile(path.join(before, "shell.js"), "utf8")).toBe(
      "// shell 1.0.0\n",
    );
  }, 60_000);

  it("changes nothing unless the user agrees", async () => {
    await publish("1.0.0");
    await running();
    await publish("1.1.0");
    expect((await update("oak")).at(-1)).toMatchObject({ step: "kept" });
    expect(await running()).toBe("1.0.0");
    expect(await scratches()).toEqual([]);
  }, 60_000);

  it("leaves nothing behind when the user presses Ctrl-C instead", async () => {
    await publish("1.0.0");
    await running();
    await publish("1.1.0");
    const child = startBuilder({ home, registry: registry.url }, [
      "--update",
      "oak",
    ]);
    const decoder = new TextDecoder();
    let out = "";
    for await (const chunk of child.stdout) {
      out += decoder.decode(chunk);
      if (stepsIn(out).at(-1)?.step === "update") {
        // The terminal stops `domicile` too, which closes the pipe.
        child.kill("SIGINT");
        await child.stdin.end();
      }
    }
    expect(stepsIn(out).at(-1)).toEqual({ step: "kept" });
    expect(await scratches()).toEqual([]);
  }, 60_000);

  it("offers the newest version that is old enough", async () => {
    await publish("1.0.0", 30);
    await running();
    await publish("1.1.0", 10);
    await publish("1.2.0", 1);
    expect((await update("oak", "accept", WAIT)).at(-2)).toMatchObject({
      step: "update",
      to: "1.1.0",
      waiting: { age: "a day old", version: "1.2.0" },
    });
    expect((await update("oak", "", WAIT)).at(-1)).toEqual({
      spec: "oak",
      step: "current",
      version: "1.1.0",
      waiting: { age: "a day old", version: "1.2.0" },
    });
  }, 60_000);

  it("never goes back from a version the user chose early", async () => {
    await publish("1.0.0", 30);
    await running();
    await publish("1.1.0", 1);
    expect((await update("oak@1.1.0", "accept", WAIT)).at(-1)).toMatchObject({
      step: "updated",
    });
    expect((await update("oak", "", WAIT)).at(-1)).toMatchObject({
      step: "current",
      version: "1.1.0",
    });
  }, 60_000);

  it("is up to date while no version is old enough", async () => {
    await publish("1.0.0", 2);
    await running();
    await publish("1.1.0", 1);
    expect((await update("oak", "", WAIT)).at(-1)).toMatchObject({
      step: "current",
      version: "1.0.0",
    });
  }, 60_000);

  it("isn't built again after the user agrees", async () => {
    const source = (version: string) =>
      registry.publish({
        files: { "index.js": `export default "${version}";` },
        manifest: { main: "index.js" },
        name: "oak",
        version,
      });
    await source("1.0.0");
    await run(["--package", "oak"]);
    await source("1.1.0");
    expect((await update("oak", "accept")).at(-1)).toEqual({ step: "updated" });
    expect((await run(["--package", "oak"])).at(-1)).toMatchObject({
      cached: true,
      step: "built",
    });
  }, 60_000);

  it("isn't offered one that doesn't build", async () => {
    await publish("1.0.0");
    await running();
    await registry.publish({
      files: { "index.js": "not a module" },
      manifest: { main: "index.js" },
      name: "oak",
      version: "1.1.0",
    });
    expect((await update("oak", "accept")).at(-1)).toMatchObject({
      step: "failed",
    });
    expect(await running()).toBe("1.0.0");
  }, 60_000);

  it("is of the shell run by a tag, where the shell runs without one too", async () => {
    await publish("1.0.0");
    await running();
    await run(["--package", "oak@latest"]);
    await publish("1.1.0");
    expect((await update("oak@latest", "accept")).at(-2)).toMatchObject({
      spec: "oak@latest",
      step: "update",
    });
    expect(await running()).toBe("1.0.0");
    // A version is one to put the shell at, even one that ran by itself.
    await run(["--package", "oak@1.1.0"]);
    await update("oak@1.1.0", "accept");
    expect(await running()).toBe("1.1.0");
  }, 60_000);

  it("fails for a shell that never ran, saying how to run it", async () => {
    expect((await update("oak")).at(-1)).toMatchObject({
      step: "failed",
      why: expect.stringContaining("domicile load-shell oak"),
    });
  }, 60_000);
});

describe("a shell that ran by its version", () => {
  beforeEach(async () => {
    await publish("1.0.0");
    await run(["--package", "oak@1.0.0"]);
    await publish("1.1.0");
  });

  it("is listed with the newer version", async () => {
    expect(await run(["--updates"])).toContainEqual(
      expect.objectContaining({
        from: "1.0.0",
        spec: "oak@1.0.0",
        to: "1.1.0",
      }),
    );
  });

  it("is never listed with an older one", async () => {
    await publish("2.0.0-beta.1");
    await run(["--package", "oak@2.0.0-beta.1"]);
    const beta = (await run(["--updates"])).find(
      ({ spec }) => spec === "oak@2.0.0-beta.1",
    );
    expect(beta).toMatchObject({ from: "2.0.0-beta.1" });
    expect(beta).not.toHaveProperty("to");
  });

  it.each([
    ["oak", "oak@<version>"],
    ["oak@1.0.0", "oak@<version>"],
    ["oak@1.1.0", "oak@1.1.0"],
  ])("says how to move to another when %s is updated", async (shell, other) => {
    expect((await update(shell)).at(-1)).toMatchObject({
      step: "failed",
      why: expect.stringContaining(`domicile try-shell ${other}`),
    });
  });
});

describe("listing updates", () => {
  it("is each shell that ran, with the version it can update to", async () => {
    await registry.publish({
      files: { "dist/shell.js": "" },
      manifest: { domicile: { shell: "dist/shell.js" } },
      name: "elm",
      version: "0.9.0",
    });
    await publish("1.0.0");
    await run(["--package", "elm"]);
    await running();
    await publish("1.1.0");
    expect(await run(["--updates"])).toEqual([
      { step: "looking" },
      { from: "0.9.0", spec: "elm", step: "listed" },
      { from: "1.0.0", spec: "oak", step: "listed", to: "1.1.0" },
    ]);
  }, 60_000);

  it("goes on past a shell it can't look up", async () => {
    await publish("1.0.0");
    await running();
    await registry.stop();
    registry = startRegistry();
    expect(await run(["--updates"])).toEqual([
      { step: "looking" },
      expect.objectContaining({
        spec: "oak",
        step: "listed",
        why: expect.any(String),
      }),
    ]);
  }, 60_000);
});
