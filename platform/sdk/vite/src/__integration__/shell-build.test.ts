import { afterEach, describe, expect, it } from "bun:test";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { build } from "vite";

import { shellBuild } from "../vite-shell";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { force: true, recursive: true })),
  );
});

/** Build a shell from `files`, and return the directory it was written to. */
const built = async (files: Record<string, string>): Promise<string> => {
  const root = await mkdtemp(path.join(tmpdir(), "shell-build-"));
  roots.push(root);
  await mkdir(path.join(root, "src"));
  const manifest = {
    name: "shell",
    policy: { layer: "app" },
    version: "1.0.0",
  };
  await Promise.all(
    Object.entries({
      "package.json": JSON.stringify(manifest),
      ...files,
    }).map(([name, text]) => Bun.write(path.join(root, name), text)),
  );
  const shell = shellBuild({ entry: "src/index.ts" });
  await build({
    base: "./",
    build: { ...shell.build, outDir: "out" },
    configFile: false,
    logLevel: "error",
    plugins: shell.plugins,
    root,
  });
  return path.join(root, "out");
};

/** Bytes past Vite's limit for inlining an asset. */
const LARGE = "x".repeat(10_000);

describe("a shell build", () => {
  // One character past ASCII makes the engine hold the whole module as
  // two-byte text, twice its size, for as long as the shell runs.
  it("writes the module in ASCII", async () => {
    const out = await built({
      "src/index.css": 'p:before { content: "🐼\u00a0"; }\n',
      "src/index.ts":
        'import "./index.css";\nexport const Shell = () => "Loading… مرحبا";\n',
    });

    const module = await readFile(path.join(out, "shell.js"), "utf8");
    expect(module).toContain("Shell");
    expect(module).toContain("content");
    expect([...module].every((character) => character <= "\u007f")).toBe(true);
  });

  // The CSS is in the document, so that is what its URLs resolve against.
  it("names the files its CSS uses by their paths from the document", async () => {
    const out = await built({
      "src/desk.png": LARGE,
      "src/desk.ttf": `${LARGE}font`,
      "src/index.css":
        '@font-face { font-family: Desk; src: url("./desk.ttf"); }\nbody { background: url("./desk.png"); }\n',
      "src/index.ts": 'import "./index.css";\nexport const Shell = () => {};\n',
    });

    const module = await readFile(path.join(out, "shell.js"), "utf8");
    const urls = [...module.matchAll(/url\(([^)]+)\)/g)].map(([, url]) =>
      String(url),
    );
    expect(urls).toHaveLength(2);
    for (const url of urls) {
      expect(await readFile(path.join(out, url), "utf8")).toContain(LARGE);
    }
  });

  it("carries the origins and permissions the shell's package.json lists", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "shell-build-"));
    const manifestFor = async (domicile: object) => {
      await writeFile(
        path.join(root, "package.json"),
        JSON.stringify({ domicile, name: "shell", policy: { layer: "app" } }),
      );
      const shell = shellBuild({ entry: "index.ts" });
      await build({
        build: { ...shell.build, emptyOutDir: true, outDir: "out" },
        configFile: false,
        logLevel: "error",
        plugins: shell.plugins,
        root,
      });
      const manifest = Bun.file(path.join(root, "out", "package.json"));
      return (await manifest.exists()) ? await manifest.json() : undefined;
    };
    try {
      await writeFile(
        path.join(root, "index.ts"),
        'export const Shell = () => "";\n',
      );
      const origins = ["https://api.example.com"];
      expect(await manifestFor({ origins, shell: "out/shell.js" })).toEqual({
        domicile: { origins },
      });
      // An empty list is not no list: it allows nothing.
      expect(await manifestFor({ permissions: [] })).toEqual({
        domicile: { origins: [], permissions: [] },
      });
      const asked = {
        permissions: ["screen"],
        reasons: { screen: "For the Record button" },
        sites: { "https://a.example": { reason: "For mail" } },
      };
      expect(await manifestFor(asked)).toEqual({
        domicile: { origins: [], ...asked },
      });
      expect(await manifestFor({ shell: "out/shell.js" })).toBeUndefined();
    } finally {
      await rm(root, { force: true, recursive: true });
    }
  });

  // The shell links it when it wants it, such as for a theme.
  it("leaves a stylesheet imported by its address in a file of its own", async () => {
    const out = await built({
      "src/index.css": "body { color: red; }\n",
      "src/index.ts":
        'import "./index.css";\nimport night from "./night.css?url";\nexport const Shell = () => night;\n',
      "src/night.css": 'body { background: url("./night.png"); }\n',
      "src/night.png": LARGE,
    });

    const module = await readFile(path.join(out, "shell.js"), "utf8");
    expect(module).toContain("color:red");
    expect(module).not.toContain("background");
    const [night = ""] = module.match(/assets\/night-[^`"']*\.css/) ?? [];
    const sheet = await readFile(path.join(out, night), "utf8");
    const [, image = ""] = sheet.match(/url\(([^)]+)\)/) ?? [];
    expect(
      await readFile(path.join(out, path.dirname(night), image), "utf8"),
    ).toContain(LARGE);
  });

  // Vite writes the two as one file.
  it("applies a stylesheet that is also imported by its address", async () => {
    const out = await built({
      "src/day.css": "body { color: red; }\n",
      "src/index.ts":
        'import "./day.css";\nimport day from "./day.css?url";\nexport const Shell = () => day;\n',
    });

    const module = await readFile(path.join(out, "shell.js"), "utf8");
    expect(module).toContain("color:red");
    const [day = ""] = module.match(/assets\/day-[^`"']*\.css/) ?? [];
    expect(await readFile(path.join(out, day), "utf8")).toContain("color:red");
  });

  // Vite's preload rejects the import when a stylesheet it lists is missing.
  it("lets a module with its own CSS load late", async () => {
    const out = await built({
      "src/index.ts":
        'export const Shell = async () => (await import("./panel")).panel;\n',
      "src/panel.css": "aside { color: red; }\n",
      "src/panel.ts": 'import "./panel.css";\nexport const panel = "panel";\n',
    });

    const names = await readdir(out, { recursive: true });
    expect(names.filter((name) => name.endsWith(".css"))).toEqual([]);
    const module = await readFile(path.join(out, "shell.js"), "utf8");
    expect(module).toContain("aside");
    expect(module).not.toMatch(/panel-[^"]*\.css/);
  });

  it("maps the module to its source past the CSS it starts with", async () => {
    const out = await built({
      "src/index.css": "body { color: red; }\n",
      "src/index.ts":
        'import "./index.css";\n\nexport const Shell = () => {\n  throw new Error("boom");\n};\n',
    });

    const lines = (await readFile(path.join(out, "shell.js"), "utf8")).split(
      "\n",
    );
    const { mappings } = JSON.parse(
      await readFile(path.join(out, "shell.js.map"), "utf8"),
    );
    // A `;` ends each of the module's lines, and the CSS's lines map nowhere.
    const mapped = String(mappings).split(";");
    const at = lines.findIndex((line) => line.includes("boom"));
    expect(mapped).toHaveLength(at + 1);
    expect(mapped[at]).not.toBe("");
  });
});
