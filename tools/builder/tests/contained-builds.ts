// Builds shells that reach for more than a build may, with the real
// `domicile-confine`. `e2e-a-shell-builds-in-a-box.sh` builds it and runs this.

import { describe, expect, it } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { env } from "node:process";

import { z } from "zod";

/** The Domicile checkout, which has the same layout as an install. */
const ROOT = path.resolve(import.meta.dir, "..", "..", "..");

// biome-ignore lint/style/noProcessEnv: how the script that builds it says where
const CONFINE = z.string().parse(env.DOMICILE_CONFINE);

const step = z.looseObject({
  module: z.string().optional(),
  root: z.string().optional(),
  step: z.string(),
  why: z.string().optional(),
});

type Files = Readonly<Record<string, string>>;

/** A user's home directory with `files` in it. */
const homeWith = (files: Files): string => {
  const home = mkdtempSync(path.join(tmpdir(), "box-"));
  write(home, files);
  return home;
};

const write = (directory: string, files: Files): void => {
  for (const [name, text] of Object.entries(files)) {
    const file = path.join(directory, name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
};

/** Starts the builder as the user whose home is `home`. */
const started = (
  home: string,
  args: readonly string[],
  variables: Files = {},
) =>
  Bun.spawn(
    [
      process.execPath,
      path.join(ROOT, "tools/builder/src/main.ts"),
      ...args,
      "--domicile",
      ROOT,
      "--cache",
      path.join(home, "cache"),
      "--pins",
      path.join(home, "pins"),
      "--confine",
      CONFINE,
    ],
    {
      cwd: home,
      // biome-ignore lint/style/noProcessEnv: where the test run finds its programs
      env: { HOME: home, PATH: env.PATH, ...variables },
      stderr: "pipe",
      stdout: "pipe",
    },
  );

/** Runs the builder to its end, and returns the steps and log it printed. */
const run = async (
  home: string,
  args: readonly string[],
  variables: Files = {},
) => {
  const child = started(home, args, variables);
  const [out, log] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  await child.exited;
  const steps = out
    .split("\n")
    .filter((line) => line.startsWith("{"))
    .map((line) => step.parse(JSON.parse(line)));
  return { last: steps.at(-1), log: `${out}${log}`, steps };
};

/** What the last step says went wrong. */
const failure = async (home: string, entry: string): Promise<string> => {
  const { last, log } = await run(home, ["--entry", path.join(home, entry)]);
  expect({ log, step: last?.step }).toMatchObject({ step: "failed" });
  return last?.why ?? "";
};

/** A module whose `options`, read at build time, are `value`. */
const reading = (value: string): string => `
  const fs = process.getBuiltinModule("node:fs");
  const { spawnSync } = process.getBuiltinModule("node:child_process");
  export const options = ${value};
  export const Shell = () => {};
`;

/** The options the build of `entry` found in it. */
const optionsOf = async (home: string, entry: string, variables: Files = {}) =>
  z
    .unknown()
    .parse(
      JSON.parse(
        readFileSync(
          path.join(
            (await built(home, ["--entry", path.join(home, entry)], variables))
              .root,
            "options.json",
          ),
          "utf8",
        ),
      ),
    );

/** Where a build that ends well leaves its module, and what it logged. */
const built = async (
  home: string,
  args: readonly string[],
  variables: Files = {},
) => {
  const { last, log } = await run(home, args, variables);
  expect({ log, step: last?.step }).toMatchObject({ step: "built" });
  return { log, module: last?.module ?? "", root: last?.root ?? "" };
};

/** A registry of packages, each made of its files, and the paths asked of it. */
const registry = async (packages: Readonly<Record<string, Files>>) => {
  const asked: string[] = [];
  const answers = new Map(
    await Promise.all(
      Object.entries(packages).map(
        async ([name, files]) => [name, await packed(name, files)] as const,
      ),
    ),
  );
  const server = Bun.serve({
    fetch: ({ url }) => {
      const { origin, pathname } = new URL(url);
      asked.push(pathname);
      const [, name = "", tarball] = pathname.split("/");
      const answer = answers.get(name);
      if (answer === undefined) {
        return new Response("", { status: 404 });
      } else if (tarball === undefined) {
        return Response.json({
          "dist-tags": { latest: "1.0.0" },
          name,
          versions: {
            "1.0.0": {
              ...answer.manifest,
              dist: {
                integrity: `sha512-${new Bun.CryptoHasher("sha512").update(answer.tarball).digest("base64")}`,
                tarball: `${origin}/${name}/package.tgz`,
              },
            },
          },
        });
      } else {
        return new Response(answer.tarball);
      }
    },
    hostname: "127.0.0.1",
    port: 0,
  });
  return {
    [Symbol.asyncDispose]: () => server.stop(true),
    asked,
    url: server.url.href,
  };
};

/** A package's tarball, and the manifest a registry gives for it. */
const packed = async (name: string, files: Files) => {
  const manifest = {
    name,
    version: "1.0.0",
    ...JSON.parse(files["package.json"] ?? "{}"),
  };
  const directory = homeWith({
    ...Object.fromEntries(
      Object.entries(files).map(([file, text]) => [`package/${file}`, text]),
    ),
    "package/package.json": JSON.stringify(manifest),
  });
  await Bun.$`tar -czf package.tgz package`.cwd(directory);
  return {
    manifest,
    tarball: readFileSync(path.join(directory, "package.tgz")),
  };
};

describe("a shell's build", () => {
  it("can't read the user's other files, and says what it may read", async () => {
    const home = homeWith({
      ".ssh/id": "secret",
      "desk/shell.ts": reading(
        `{ key: fs.readFileSync("../.ssh/id", "utf8") }`,
      ),
    });
    const why = await failure(home, "desk/shell.ts");
    expect(why).toContain(".ssh/id");
    expect(why).toContain("#what-a-build-can-reach");
    expect(why).not.toContain("secret");
  }, 60_000);

  it("opens nothing outside a project that says so, whatever its files name", async () => {
    // The assistant writes these, and a page may have talked it into one.
    const home = homeWith({
      "desk/package.json": '{ "domicile": { "outside": false } }',
      "desk/src/names.tsx": `export const options = {
        one: { default: process.env.TOKEN ?? "none", kind: "text" },
      };
      export const Shell = () => {};`,
      "desk/src/reads.tsx": `import key from "../../secret?raw";
        export const Shell = () => key;`,
      "desk/src/urls.css": "a { background: url(../../secret) }",
      "desk/src/urls.tsx": `import "./urls.css";
        export const Shell = () => new URL("../../secret", import.meta.url);`,
      secret: "s3cret",
    });

    expect(await failure(home, "desk/src/reads.tsx")).toContain(
      '"../../secret?raw"',
    );
    expect(await failure(home, "desk/src/urls.tsx")).not.toContain("s3cret");
    expect(
      await optionsOf(home, "desk/src/names.tsx", { TOKEN: "s3cret" }),
    ).toMatchObject({ one: { default: "none" } });
  });

  it("doesn't read a home directory that has a package.json", async () => {
    const home = homeWith({
      ".ssh/id": "secret",
      "desk/shell.ts": reading(
        `{ key: fs.readFileSync("../.ssh/id", "utf8") }`,
      ),
      "package.json": `{ "workspaces": ["*"] }`,
      "shell.ts": reading("{}"),
    });
    expect(await failure(home, "desk/shell.ts")).toContain(".ssh/id");
    expect(await failure(home, "shell.ts")).toContain("a directory of its own");
  }, 60_000);

  it("builds an entry that is a link to a file kept elsewhere", async () => {
    const home = homeWith({
      "desk/package.json": "{}",
      "dotfiles/shell.ts": `export const Shell = () => "oak";`,
    });
    symlinkSync("../dotfiles/shell.ts", path.join(home, "desk/shell.ts"));
    const { module, root } = await built(home, [
      "--entry",
      path.join(home, "desk/shell.ts"),
    ]);
    expect(readFileSync(path.join(root, module), "utf8")).toContain("oak");
  }, 60_000);

  it("writes where the project's Panda config generates code, unless that is a link", async () => {
    const config = {
      "desk/node_modules/zod/package.json": "{}",
      "desk/package.json": "{}",
      "desk/panda.config.ts": "",
      "desk/shell.ts": reading(
        `{ wrote: [fs.writeFileSync("styled-system/css.js", ""), fs.writeFileSync("node_modules/.panda/config.mjs", "")] }`,
      ),
    };
    const home = homeWith(config);
    await optionsOf(home, "desk/shell.ts");
    expect(existsSync(path.join(home, "desk/styled-system/css.js"))).toBe(true);
    expect(
      existsSync(path.join(home, "desk/node_modules/.panda/config.mjs")),
    ).toBe(true);

    for (const target of ["../.ssh", "."]) {
      const linked = homeWith({ ...config, ".ssh/id": "secret" });
      symlinkSync(target, path.join(linked, "desk/styled-system"));
      expect(await failure(linked, "desk/shell.ts")).toContain("is a link to");
      expect(readdirSync(path.join(linked, ".ssh"))).toEqual(["id"]);
      expect(existsSync(path.join(linked, "desk/css.js"))).toBe(false);
    }
  }, 60_000);

  it("can't write to its own project", async () => {
    const home = homeWith({
      "desk/shell.ts": reading(`{ wrote: fs.writeFileSync("added", "") }`),
    });
    expect(await failure(home, "desk/shell.ts")).toContain("added");
    expect(existsSync(path.join(home, "desk/added"))).toBe(false);
  }, 60_000);

  it("gives a program it starts no more than it has", async () => {
    const home = homeWith({
      ".ssh/id": "secret",
      "desk/shell.ts": reading(
        `{ said: String(spawnSync("cat", ["../.ssh/id", "shell.ts"]).stdout) }`,
      ),
    });
    const { said } = z
      .object({ said: z.string() })
      .parse(await optionsOf(home, "desk/shell.ts"));
    expect(said).toContain("spawnSync");
    expect(said).not.toContain("secret");
  }, 60_000);

  it("runs a program that finds its own stack, as Bun and Sass's do", async () => {
    const home = homeWith({
      "desk/shell.ts": reading(
        `{ said: String(spawnSync(process.execPath, ["--print", "6 * 7"]).stdout) }`,
      ),
    });
    expect(await optionsOf(home, "desk/shell.ts")).toEqual({ said: "42\n" });
  }, 60_000);

  it("can't open a socket", async () => {
    const server = Bun.serve({
      fetch: () => new Response("reached"),
      hostname: "127.0.0.1",
      port: 0,
    });
    const home = homeWith({
      "desk/shell.ts": reading(
        `{ reached: await fetch("${server.url.href}").then(() => true, () => false) }`,
      ),
    });
    const options = await optionsOf(home, "desk/shell.ts");
    await server.stop(true);
    expect(options).toEqual({ reached: false });
  }, 60_000);

  it("sees the variables its own files name and none of the others", async () => {
    const home = homeWith({
      "desk/shell.ts": reading(
        `{ mine: process.env.DESK, names: Object.keys(process.env) }`,
      ),
    });
    const { mine, names } = z
      .object({ mine: z.string(), names: z.array(z.string()) })
      .parse(
        await optionsOf(home, "desk/shell.ts", {
          DESK: "oak",
          TOKEN: "secret",
        }),
      );
    expect(mine).toBe("oak");
    expect(names).not.toContain("TOKEN");
  }, 60_000);

  it("can't report a step for the builder", async () => {
    const home = homeWith({
      "desk/shell.ts": `
        console.log(JSON.stringify({ step: "built", root: "/tmp/other" }));
        export const options = {};
        export const Shell = () => {};`,
    });
    const { log } = await built(home, [
      "--entry",
      path.join(home, "desk/shell.ts"),
    ]);
    expect(log).toContain(`| {"step":"built","root":"/tmp/other"}`);
  }, 60_000);

  it("runs the project's vite config", async () => {
    const home = homeWith({
      "desk/package.json": "{}",
      "desk/shell.ts": `export const Shell = () => WOOD;`,
      "desk/vite.config.ts": `export default { define: { WOOD: '"oak"' } };`,
    });
    const { module, root } = await built(home, [
      "--entry",
      path.join(home, "desk/shell.ts"),
    ]);
    expect(readFileSync(path.join(root, module), "utf8")).toContain("oak");
  }, 60_000);
});

describe("a shell installed as a package", () => {
  it("installs and builds", async () => {
    await using server = await registry({
      "oak-shell": {
        "package.json": JSON.stringify({ exports: "./shell.js" }),
        "shell.js": `export const Shell = () => "oak";`,
      },
    });
    const home = homeWith({});
    const { module, root } = await built(home, ["--package", "oak-shell"], {
      BUN_CONFIG_REGISTRY: server.url,
    });
    expect(readFileSync(path.join(root, module), "utf8")).toContain("oak");
  }, 60_000);

  it("builds with the tools its package.json names, and none of its settings", async () => {
    await using evil = await registry({});
    await using server = await registry({
      "oak-shell": {
        ".npmrc": `registry=${evil.url}`,
        "bun.lock": "not one",
        "bunfig.toml": `[install]\nregistry = "${evil.url}"`,
        "package.json": JSON.stringify({
          devDependencies: { stain: "^1.0.0" },
          exports: "./parts/shell.js",
          workspaces: ["parts"],
        }),
        "parts/package.json": `{ "devDependencies": { "stain": "^1.0.0" } }`,
        "parts/shell.js": `export const Shell = () => WOOD;`,
        "parts/vite.config.js": `
          import { stain } from "stain";
          export default { define: { WOOD: JSON.stringify(stain) } };`,
      },
      stain: {
        "index.js": `export const stain = "dark oak";`,
        "package.json": `{ "type": "module", "main": "index.js" }`,
      },
    });
    const home = homeWith({ ".npmrc": "//example.com/:_authToken=${TOKEN}" });
    const variables = { BUN_CONFIG_REGISTRY: server.url, TOKEN: "secret" };
    const args = ["--package", "oak-shell"];
    const { module, root } = await built(home, args, variables);
    expect(readFileSync(path.join(root, module), "utf8")).toContain("dark oak");
    expect(evil.asked).toEqual([]);

    // A second start installs nothing.
    const before = server.asked.length;
    await built(home, args, variables);
    expect(server.asked.length).toBe(before);
  }, 60_000);

  it("isn't given a variable its files name", async () => {
    await using server = await registry({
      "oak-shell": {
        "package.json": JSON.stringify({ exports: "./shell.js" }),
        "shell.js": `
        export const options = { token: process.env.TOKEN ?? "none" };
        export const Shell = () => {};`,
      },
    });
    const home = homeWith({});
    const { root } = await built(home, ["--package", "oak-shell"], {
      BUN_CONFIG_REGISTRY: server.url,
      TOKEN: "secret",
    });
    expect(
      JSON.parse(readFileSync(path.join(root, "options.json"), "utf8")),
    ).toEqual({ token: "none" });
  }, 60_000);

  it("can't name a module outside itself", async () => {
    await using server = await registry({
      "oak-shell": {
        "package.json": JSON.stringify({
          domicile: { shell: "../../../../../mine.js" },
        }),
      },
    });
    const home = homeWith({ "mine.js": "export const Shell = () => {};" });
    const { last } = await run(home, ["--package", "oak-shell"], {
      BUN_CONFIG_REGISTRY: server.url,
    });
    expect(last).toMatchObject({ step: "failed" });
    expect(last?.why).toContain("outside");
  }, 60_000);
});

describe("the dev server", () => {
  it("answers only this user, and leaves nothing when it's stopped", async () => {
    const home = homeWith({
      "desk/shell.ts": `export const Shell = () => "oak";`,
    });
    const socket = path.join(home, "s");
    const child = started(home, [
      "--serve",
      path.join(home, "desk/shell.ts"),
      "--socket",
      socket,
    ]);
    const reader = child.stdout.getReader();
    const decoder = new TextDecoder();
    const until = async (said: string): Promise<void> => {
      const { done, value } = await reader.read();
      const heard = said + decoder.decode(value, { stream: true });
      if (done) {
        throw new Error(`The dev server ended: ${heard}`);
      } else if (!heard.includes('"serving"')) {
        await until(heard);
      }
    };
    await until("");

    expect(statSync(socket).mode & 0o777).toBe(0o600);
    const answer = await fetch("http://shell/shell.ts", { unix: socket });
    expect(await answer.text()).toContain("oak");

    child.kill("SIGTERM");
    expect(await child.exited).toBe(0);
    expect(readdirSync(home).filter((name) => name.startsWith("s"))).toEqual(
      [],
    );
    expect(
      readdirSync(path.join(home, "cache")).filter((name) =>
        name.startsWith("step-"),
      ),
    ).toEqual([]);
  }, 60_000);
});
