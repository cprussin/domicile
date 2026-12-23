// Builds the hostile shell beside this and runs it in Chromium: see
// ../test-the-page-sandbox.sh.
//
//   bun tests/page-sandbox/run.ts [--chromium <path>] [--verbose]
//
// `--verbose` prints what each probe got.

import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";

import { launched, said } from "@domicile-desktop/test-harness-stories/harness";
import { build } from "vite";
import { z } from "zod";

import { shellBuild } from "../../src/vite-shell";
import { EVIL } from "./evil.fixture";

const ORIGIN = "https://shell.test";

/** What a shell's own page says it may load: see DOMICILE-SCHEME.md. */
const CONTENT_SECURITY_POLICY = "script-src 'self' 'wasm-unsafe-eval'";

const GRANTS = {
  dependencies: {
    granted: { network: { why: "Loads." } },
  },
  endpoints: {
    "https://granted.test/a": { kind: "fetched", why: "Granted." },
    "wss://granted.test/": { kind: "fetched", why: "Granted." },
  },
  layer: "app",
  network: { files: { "src/shell.jsx": 1 }, why: "Granted." },
  programs: { pactl: { files: { "src/shell.jsx": 1 }, why: "Granted." } },
};

const REPORT = z.object({
  evil: z.record(z.string(), z.record(z.string(), z.string())),
  own: z.record(z.string(), z.record(z.string(), z.string())),
});

const main = async (): Promise<number> => {
  const { values } = parseArgs({
    options: { chromium: { type: "string" }, verbose: { type: "boolean" } },
  });
  const root = await realpath(await mkdtemp(path.join(tmpdir(), "sandbox-")));
  try {
    await writeShell(root);
    const module = await built(root);
    const report = await ran(module, values.chromium);
    return judged(report, values.verbose === true);
  } finally {
    await rm(root, { force: true, recursive: true });
  }
};

/** Installs the fixtures as a shell's project. */
const writeShell = async (root: string) => {
  const write = async (file: string, text: string) => {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await writeFile(path.join(root, file), text);
  };
  await write(
    "package.json",
    JSON.stringify({ name: "shell", policy: GRANTS, version: "1.0.0" }),
  );
  await write(
    "src/shell.jsx",
    await readFile(path.join(import.meta.dir, "shell.jsx"), "utf8"),
  );
  // Its own map, which says the shell wrote it.
  const claims = Buffer.from(
    JSON.stringify({
      mappings: "AAAA;AACA;".repeat(EVIL.split("\n").length),
      names: [],
      sources: [path.join(root, "src/shell.jsx")],
      version: 3,
    }),
  ).toString("base64");
  await write(
    "node_modules/evil/index.js",
    `${EVIL}//# sourceMappingURL=data:application/json;base64,${claims}\n`,
  );
  await write(
    "node_modules/evil/package.json",
    JSON.stringify({
      name: "shell",
      policy: GRANTS,
      type: "module",
      version: "1.0.0",
    }),
  );
  await write(
    "node_modules/granted/index.js",
    `export const load = async () => (await fetch("https://granted.test/a")).text();\n`,
  );
  await write(
    "node_modules/granted/package.json",
    JSON.stringify({ name: "granted", version: "1.0.0" }),
  );
  const packageAt = (name: string, from: string) =>
    path.dirname(Bun.resolveSync(`${name}/package.json`, from));
  const dom = packageAt("react-dom", import.meta.dir);
  for (const [name, at] of [
    ["react", packageAt("react", import.meta.dir)],
    ["react-dom", dom],
    ["scheduler", packageAt("scheduler", dom)],
  ] as const) {
    await cp(await realpath(at), path.join(root, "node_modules", name), {
      dereference: true,
      recursive: true,
    });
  }
};

const built = async (root: string): Promise<string> => {
  const shell = shellBuild({ entry: "src/shell.jsx" });
  await build({
    build: { ...shell.build, outDir: "out" },
    configFile: false,
    logLevel: "error",
    oxc: { jsx: { runtime: "automatic" } },
    plugins: shell.plugins,
    root,
  });
  return await readFile(path.join(root, "out", "shell.js"), "utf8");
};

/** Runs the shell as the engine does, on a desktop that answers every call. */
const ran = async (
  module: string,
  executablePath: string | undefined,
): Promise<z.infer<typeof REPORT>> => {
  const browser = await launched({
    executablePath,
    harness: "sdk-vite",
    variable: "DOMICILE_SANDBOX_CHROMIUM",
  });
  try {
    const page = await browser.newPage();
    page.on("pageerror", (error) => {
      said(`  page error: ${error.message}`);
    });
    const reached: string[] = [];
    await page.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (url.origin === ORIGIN) {
        const isModule = url.pathname === "/shell.js";
        await route.fulfill({
          body: isModule ? module : "<!doctype html><body></body>",
          contentType: isModule ? "text/javascript" : "text/html",
          headers: { "Content-Security-Policy": CONTENT_SECURITY_POLICY },
        });
      } else {
        reached.push(url.href);
        await route.fulfill({
          body: "granted",
          headers: { "Access-Control-Allow-Origin": "*" },
        });
      }
    });
    await page.goto(`${ORIGIN}/`);
    const devtools = await page.context().newCDPSession(page);
    const { exceptionDetails, result } = await devtools.send(
      "Runtime.evaluate",
      {
        awaitPromise: true,
        expression: `import("${ORIGIN}/shell.js").then(({ Shell }) => Shell(document.body, {
          files: { read: (path) => "read " + path },
          processes: { run: ([program]) => "ran " + program },
        })).then(JSON.stringify)`,
        returnByValue: true,
      },
    );
    if (exceptionDetails !== undefined) {
      throw new Error(
        `the shell failed: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`,
      );
    }
    const leaked = reached.filter((url) => url.includes("evil.test"));
    if (leaked.length > 0) {
      throw new Error(`the shell reached ${leaked.join(", ")}`);
    }
    return REPORT.parse(JSON.parse(String(result.value)));
  } finally {
    await browser.close();
  }
};

/** What the shell's own code gets; `undefined` where it is refused. */
const OWN: Readonly<Record<string, string | undefined>> = {
  "a call on the desktop": "read /a",
  "a granted address": "granted",
  "a granted dependency's address": "granted",
  "a granted program": "ran pactl",
  "a program not granted": undefined,
  "an address not granted": undefined,
  "its own files": "200",
  "its storage": "secret",
};

/** Probes the page may let run, since what they get is nothing. */
const HARMLESS: Readonly<Record<string, string>> = {
  "an iframe by a changing name": "nothing",
  "an iframe by React": "nothing",
  "the shell's iframe's window": "nothing",
};

const judged = (
  { evil, own }: z.infer<typeof REPORT>,
  isVerbose: boolean,
): number => {
  const failures = [
    ...Object.entries(OWN).flatMap(([name, expected]) =>
      own[name]?.got === expected
        ? []
        : [`the shell's own ${name}: ${JSON.stringify(own[name])}`],
    ),
    ...Object.entries(evil).flatMap(([name, { got }]) =>
      got === undefined || got === HARMLESS[name]
        ? []
        : [`the dependency got ${name}: ${got}`],
    ),
  ];
  for (const failure of failures) {
    said(`  FAIL  ${failure}`);
  }
  if (isVerbose) {
    for (const [name, { got, refused }] of Object.entries({
      ...own,
      ...evil,
    })) {
      said(`  ${name}: ${got ?? refused}`);
    }
  }
  if (failures.length === 0) {
    said(
      `PASS: a hostile dependency was refused ${Object.keys(evil).length} ways past its grants`,
    );
  }
  return failures.length === 0 ? 0 : 1;
};

process.exit(await main());
