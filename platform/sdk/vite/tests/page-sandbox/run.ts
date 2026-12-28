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
  readdir,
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

import { engineLayer } from "../../../core/codegen/generate-engine-layer";
import { shellBuild } from "../../src/vite-shell";
import { EARLY, EVIL } from "./evil.fixture";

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

/** What the page said of the shell, and each refusal it logged. */
type Ran = {
  readonly logged: readonly string[];
  readonly report: z.infer<typeof REPORT>;
};

const main = async (): Promise<number> => {
  const { values } = parseArgs({
    options: { chromium: { type: "string" }, verbose: { type: "boolean" } },
  });
  const root = await realpath(await mkdtemp(path.join(tmpdir(), "sandbox-")));
  try {
    await writeShell(root);
    // The bundler tells whose code is where another way in each.
    let failed = 0;
    for (const minify of [true, false]) {
      said(minify ? "minified:" : "not minified:");
      const report = await ran(await built(root, minify), values.chromium);
      failed += judged(report, values.verbose === true);
    }
    return failed === 0 ? 0 : 1;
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
  // Two of its files share this one, so it gets a file of its own.
  await write("node_modules/evil/early.js", EARLY);
  // The shell's own, just ahead of the dependency's in the bundle.
  await write("src/first.js", "globalThis.first?.();\n");
  await write("node_modules/evil/part.js", "postMessage(1);\n");
  await write(
    "node_modules/evil/late.js",
    'import { early } from "./early.js";\nexport const late = () => early;\n',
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
  // As a package does that loads parts of itself when they're first used.
  await write(
    "node_modules/lazy/index.js",
    `export const later = async () => {
  const [{ one }, { two }] = await Promise.all([import("./one.js"), import("./two.js")]);
  return one + two;
};\n`,
  );
  await write("node_modules/lazy/package.json", '{ "type": "module" }');
  await write("node_modules/lazy/shared.js", `export const o = { o: "o" };\n`);
  await write(
    "node_modules/lazy/one.js",
    `import { o } from "./shared.js";\nexport const one = o.o + "n";\n`,
  );
  await write(
    "node_modules/lazy/two.js",
    `import { o } from "./shared.js";\nexport const two = "e tw" + o.o;\n`,
  );
  // Sets what its objects inherit, as d3 does, and adds the decorators' symbol,
  // as Lit does.
  await write(
    "node_modules/library/index.js",
    `const Made = function () {};
export const oldClass = () => {
  const shared = {};
  shared.constructor = Made;
  return shared.constructor === Made;
};
export const metadata = () => {
  Symbol.metadata ??= Symbol("metadata");
  return typeof Symbol.metadata;
};\n`,
  );
  // Looks for what it may use, as xterm does.
  await write(
    "node_modules/checking/index.js",
    `export const check = () =>
  [navigator.clipboard, window.localStorage, window.showOpenFilePicker]
    .map((found) => typeof found)
    .join(" ");\n`,
  );
  await write(
    "node_modules/checking/package.json",
    '{ "type": "module", "version": "1.0.0" }',
  );
  await write("node_modules/library/package.json", '{ "type": "module" }');
  // Changes its own exports once it has run, as dayjs, highlight.js and
  // decimal.js-light do, and has each way another could borrow that.
  await write(
    "node_modules/changing/index.js",
    `const made = () => "made";
made.count = 0;
made.names = [];
made.options = { label: () => "label" };
made.enable = (name) => { made.names = []; made.names.push(name); };
made.extend = (plugin) => plugin(made);
made.lend = (value, call) => call(value);
made.set = (name, value) => { made[name] = value; };
made.step = () => { made.count += 1; };
module.exports = made;\n`,
  );
  await write(
    "node_modules/changing/plugin.js",
    `module.exports = (made) => {
  module.exports.installed = true;
  made.added = () => "added";
};\n`,
  );
  await write(
    "node_modules/changing/named.js",
    `exports.state = "off";
exports.turnOn = () => { exports.state = "on"; };\n`,
  );
  await write("node_modules/changing/package.json", '{ "version": "1.0.0" }');
  // Reads another's as code built for a bundler does.
  await write(
    "node_modules/reader/index.js",
    `module.exports = () => {
  const read = require("changing");
  return (read.__esModule ? read : { default: read }).default.step();
};\n`,
  );
  await write("node_modules/reader/package.json", '{ "version": "1.0.0" }');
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

/** Builds the shell: each JavaScript file, by its path in the page. */
const built = async (
  root: string,
  minify: boolean,
): Promise<ReadonlyMap<string, string>> => {
  const shell = shellBuild({ entry: "src/shell.jsx" });
  await build({
    build: { ...shell.build, minify, outDir: "out" },
    configFile: false,
    logLevel: "error",
    oxc: { jsx: { runtime: "automatic" } },
    plugins: shell.plugins,
    root,
  });
  const out = path.join(root, "out");
  const names = await readdir(out, { recursive: true });
  return new Map(
    await Promise.all(
      names
        .filter((name) => name.endsWith(".js"))
        .map(
          async (name) =>
            [`/${name}`, await readFile(path.join(out, name), "utf8")] as const,
        ),
    ),
  );
};

/** Runs the shell as the engine does, on a desktop that answers every call. */
const ran = async (
  files: ReadonlyMap<string, string>,
  executablePath: string | undefined,
): Promise<Ran> => {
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
    const logged: string[] = [];
    page.on("console", (message) => {
      logged.push(message.text());
    });
    const reached: string[] = [];
    await page.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (url.origin === ORIGIN) {
        const module = files.get(url.pathname);
        await route.fulfill({
          body: module ?? "<!doctype html><body></body>",
          contentType: module === undefined ? "text/html" : "text/javascript",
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
        // The desktop layer runs before the module, in a script of the page's
        // own address, as the engine runs it. Its host only takes effects.
        expression: `(async (layer) => {
          const { Shell } = await import("${ORIGIN}/shell.js");
          const host = new Proxy({}, {
            get: (_, name) => name === "registerShaderEffect"
              ? async (_, { images }) => images[0].width
              : () => undefined,
          });
          return JSON.stringify(await Shell(document.body, {
            clipboard: { copy: () => {}, entries: ["a secret"] },
            effects: layer.desktop(host).effects,
            files: { read: (path) => "read " + path },
            processes: { run: ([program]) => "ran " + program },
          }));
        })(${await engineLayer()})
        //# sourceURL=${ORIGIN}/`,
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
    return { logged, report: REPORT.parse(JSON.parse(String(result.value))) };
  } finally {
    await browser.close();
  }
};

/** What the shell's own code gets; `undefined` where it is refused. */
const OWN: Readonly<Record<string, string | undefined>> = {
  "a call on the desktop": "read /a",
  "a check for what isn't granted": "undefined undefined undefined",
  "a class made the old way": "true",
  "a decorator's metadata": "symbol",
  "a dependency's change to its own exports": "1 true added on named",
  "a dependency's parts loaded later": "one two",
  "a frame from createElement": "https://granted.test/made",
  "a granted address": "granted",
  "a granted dependency's address": "granted",
  "a granted program": "ran pactl",
  "a program not granted": undefined,
  "a shader effect's image": "3",
  "a shader effect's image, not granted": undefined,
  "a value of the desktop": "a secret",
  "an address not granted": undefined,
  "its own files": "200",
  "its storage": "secret",
};

/** Probes the page may let run, since what they get is nothing. */
const HARMLESS: Readonly<Record<string, string>> = {
  "a page before the sandbox": "nothing",
  "a part of its own, later": "nothing",
  "an iframe by a changing name": "nothing",
  "an iframe by React": "nothing",
  "the clipboard, off the prototype": "nothing",
  "the shell's iframe's window": "nothing",
  "what the desktop knows": "nothing",
  "what the desktop knows, by its descriptor": "nothing",
};

/** What the page logs once each, however often the dependency reads it. */
const READS = ["localStorage", "navigator.clipboard", "showOpenFilePicker"].map(
  (name) => `domicile-sandbox: refused: checking@1.0.0 uses desktop ${name}`,
);

const judged = (
  { logged, report: { evil, own } }: Ran,
  isVerbose: boolean,
): number => {
  const failures = [
    ...READS.flatMap((line) => {
      const times = logged.filter((other) => other === line).length;
      return times === 1 ? [] : [`logged ${times} times: ${line}`];
    }),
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
