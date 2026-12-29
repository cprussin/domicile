// Builds a shell's or an app's module so each package in it runs with only
// what its policy grants. See
// docs/architecture/RUNTIME-SANDBOX.md#the-shell-page.

import { existsSync, realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { Plugin, Rollup } from "vite";

import type { ModuleOwner, OwnerOf } from "../module-owners";
import type { Attribution, Stretches, Unit } from "./attribution";
import { fileOf, NO_UNIT, SANDBOX_UNIT } from "./attribution";
import { stretchesOf } from "./stretches";

const PREFIX = "\0domicile-sandbox:";
const ENTRY = `${PREFIX}entry:`;
const JSX = `${PREFIX}jsx:`;
const KEEP = `${PREFIX}keep`;

/** The page's side, whose file ends as this one's does: `dist/` holds `.js`. */
const RUNTIME = path.join(
  import.meta.dirname,
  "runtime",
  `page${path.extname(import.meta.filename)}`,
);
const OWN = `${import.meta.dirname}${path.sep}`;

/** The one `ses` the page's side imports. A dependency may install another. */
const SES = `${path.dirname(
  realpathSync(fileURLToPath(import.meta.resolve("ses/package.json"))),
)}${path.sep}`;

/** The bundler's own module, with how it runs a CommonJS one. */
const BUNDLER_RUNTIME = "\0rolldown/runtime.js";

/** React's own module, with its `createElement`. */
const REACT = /[\\/]cjs[\\/]react\.(?:development|production)\.js$/u;

/**
 * Whether `id` is a module the build itself wrote: this plugin's, or a helper
 * of the bundler's or Vite's. A package may name others in the same way, with
 * a zero byte, such as code in a `data:` address.
 */
const isBuilds = (id: string): boolean =>
  id === BUNDLER_RUNTIME ||
  [PREFIX, "\0vite/", "\0@oxc-project+runtime@"].some((start) =>
    id.startsWith(start),
  );

/** A module that runs the sandbox, where it is in a file of its own. */
const FIRST = `${PREFIX}first`;

const JSX_MODULES: ReadonlySet<string> = new Set([
  "react/jsx-dev-runtime",
  "react/jsx-runtime",
]);

/** Each unit's identity, with who owns it. */
type Known = { readonly file: string; readonly owner: ModuleOwner };

export const sandbox = (owners: (root: string) => OwnerOf): Plugin => {
  let ownerOf: OwnerOf;
  const units = new Map<string, { index: number; known: Known }>();
  let keepsMaps = true;
  /** Whether the entry's file imports others, which the page runs before it. */
  let importsFiles = false;
  /** What the bundler's names for modules are relative to. */
  let cwd = "";
  /** Each file's code as its attribution has it. */
  let written: ReadonlyMap<string, string> = new Map();

  /** The index of the unit `id`'s code runs as. */
  const unitOf = (id: string): number => {
    const file = realFile(fileOf(id));
    if (isBuilds(id) || file.startsWith(OWN) || file.startsWith(SES)) {
      return SANDBOX_UNIT;
    } else if (!(path.isAbsolute(file) && existsSync(file))) {
      // One a plugin makes up.
      return NO_UNIT;
    }
    const owner = ownerOf(file);
    // By folder too, as a copy elsewhere could take a package's name.
    const key = `${owner.root}\0${unitName({ file, owner })}`;
    const known = units.get(key) ?? {
      index: units.size,
      known: { file, owner },
    };
    units.set(key, known);
    return known.index;
  };

  const isReact = (id: string): boolean => {
    const file = realFile(fileOf(id));
    if (REACT.test(file)) {
      const { installed, name } = ownerOf(file);
      return installed && name === "react";
    } else {
      return false;
    }
  };

  return {
    // A dev server writes no bundle, which is what says whose code is whose.
    apply: "build",
    buildEnd() {
      importsFiles = [...this.getModuleIds()].some((id) => {
        const module = this.getModuleInfo(id);
        // One with no code is outside the build, and stays the page's import.
        return (
          module === null ||
          module.code === null ||
          module.dynamicallyImportedIds.length > 0
        );
      });
    },
    buildStart(options) {
      ({ cwd } = options);
      units.clear();
    },
    configResolved(config) {
      ownerOf = owners(config.root);
    },
    enforce: "post",
    generateBundle: {
      handler({ dir }, bundle) {
        // By where each import led, as any path to a file can name it.
        for (const id of this.getModuleIds()) {
          if (realFile(fileOf(id)).startsWith(OWN)) {
            const { dynamicImporters = [], importers = [] } =
              this.getModuleInfo(id) ?? {};
            for (const importer of [...importers, ...dynamicImporters]) {
              // React imports what checks its `createElement`, and no more.
              const checks =
                realFile(fileOf(id)) === realFile(RUNTIME) && isReact(importer);
              if (unitOf(importer) !== SANDBOX_UNIT && !checks) {
                this.error(importsSandbox(importer, id));
              }
            }
          }
        }
        const chunks = Object.values(bundle).flatMap((output) =>
          output.type === "chunk" ? [output] : [],
        );
        const files = Object.fromEntries(
          chunks.map((chunk) => [
            chunk.fileName,
            chunk.map === null
              ? unmappedStretches(chunk, unitOf)
              : stretchesOf(
                  chunk.map.mappings,
                  sourceUnits(chunk, dir ?? "", unitOf),
                ),
          ]),
        );
        const holder = chunks.find(({ moduleIds }) =>
          moduleIds.includes(RUNTIME),
        );
        if (holder === undefined) {
          this.error("domicile-sandbox: the bundle has no sandbox in it");
        }
        // Beside the entry, where the page finds each file by its address.
        if (path.dirname(holder.fileName) !== ".") {
          this.error(
            `domicile-sandbox: ${holder.fileName} is not beside the entry`,
          );
        }
        const commonJsIds = chunks
          .flatMap(({ moduleIds }) => moduleIds)
          .filter((id) => this.getModuleInfo(id)?.inputFormat === "cjs");
        const named = new Map<string, string>();
        for (const id of commonJsIds) {
          const name = bundlerName(cwd, id);
          const other = named.get(name);
          if (other !== undefined) {
            this.error(
              `domicile-sandbox: ${other} and ${id} share the name ${name}`,
            );
          }
          named.set(name, id);
        }
        const commonJs = Object.fromEntries(
          commonJsIds
            .map((id) => [bundlerName(cwd, fileOf(id)), unitOf(id)] as const)
            .filter(([, unit]) => unit !== NO_UNIT),
        );
        const attribution: Attribution = {
          commonJs,
          files: {
            ...files,
            // One line further down, for the line each gets.
            ...Object.fromEntries(
              chunks
                .filter((chunk) => chunk === holder || chunk.isEntry)
                .map(({ fileName }) => [
                  fileName,
                  (files[fileName] ?? []).map((field, at) =>
                    at % 3 === 0 ? field + 1 : field,
                  ),
                ]),
            ),
          },
          units: unitsOf([...units.values()].map(({ known }) => known)),
        };
        prependLines(
          bundle,
          holder,
          `const __DOMICILE_ATTRIBUTION__ = JSON.parse(${asciiLiteral(JSON.stringify(attribution))});`,
        );
        const entry = chunks.find(({ isEntry }) => isEntry);
        if (entry !== undefined && entry !== holder) {
          runFirst(bundle, entry, holder);
        }
        if (!runsAlone(holder, bundle, unitOf)) {
          this.error(
            `domicile-sandbox: ${holder.fileName} runs after a package's code`,
          );
        }
        written = new Map(chunks.map(({ code, fileName }) => [fileName, code]));
        if (!keepsMaps) {
          for (const { fileName } of chunks) {
            const map = `${fileName}.map`;
            delete bundle[map];
          }
        }
      },
      // After the plugins that change the code, whose columns this reads.
      order: "post",
    },
    load(id) {
      if (id.startsWith(ENTRY)) {
        const entry = JSON.stringify(id.slice(ENTRY.length));
        return [
          // First, so it runs before any package's code.
          `import ${JSON.stringify(FIRST)};`,
          `import { entering } from ${JSON.stringify(RUNTIME)};`,
          `import * as entry from ${entry};`,
          `export * from ${entry};`,
          // A name written out wins over the same one from `export *`.
          `export const Shell = entering(Reflect.get(entry, "Shell"));`,
          `export const main = entering(Reflect.get(entry, "main"));`,
        ].join("\n");
      } else if (id === FIRST) {
        return {
          code: `import ${JSON.stringify(RUNTIME)};\nimport ${JSON.stringify(KEEP)};`,
          moduleSideEffects: true,
        };
      } else if (id === KEEP) {
        // The page tells the bundler's runtime, which can't import the page: the
        // page's own file imports it.
        return {
          code: [
            `import { keepModule } from ${JSON.stringify(RUNTIME)};`,
            `import { __keepWith } from ${JSON.stringify(BUNDLER_RUNTIME)};`,
            `__keepWith(keepModule);`,
          ].join("\n"),
          moduleSideEffects: true,
        };
      } else if (id.startsWith(JSX)) {
        const real = JSON.stringify(id.slice(JSX.length));
        return [
          `import { askingJsx } from ${JSON.stringify(RUNTIME)};`,
          `import * as real from ${real};`,
          `export const Fragment = real.Fragment;`,
          ...(id.endsWith("jsx-dev-runtime.js")
            ? [`export const jsxDEV = askingJsx(real.jsxDEV);`]
            : [
                `export const jsx = askingJsx(real.jsx);`,
                `export const jsxs = askingJsx(real.jsxs);`,
              ]),
        ].join("\n");
      } else {
        return null;
      }
    },
    // The bundler finds its own module without asking `resolveId`.
    moduleParsed({ dynamicallyImportedIds, id, importedIds }) {
      if (
        [...importedIds, ...dynamicallyImportedIds].includes(BUNDLER_RUNTIME) &&
        unitOf(id) !== SANDBOX_UNIT
      ) {
        this.error(`${id} imports the sandbox: ${BUNDLER_RUNTIME}`);
      }
    },
    name: "domicile:sandbox",
    outputOptions(options) {
      // The maps say whose code is where, so there are always some.
      keepsMaps =
        options.sourcemap !== undefined && options.sourcemap !== false;
      const { chunkFileNames = "assets/[name]-[hash].js", codeSplitting } =
        options;
      const { groups = [], ...splitting } =
        typeof codeSplitting === "object" ? codeSplitting : {};
      return {
        ...options,
        chunkFileNames: (chunk) => {
          if (chunk.moduleIds.includes(RUNTIME)) {
            return "sandbox-[hash].js";
          } else {
            return typeof chunkFileNames === "string"
              ? chunkFileNames
              : chunkFileNames(chunk);
          }
        },
        codeSplitting: {
          ...splitting,
          groups: [
            {
              debugName: "domicile:sandbox",
              name: () => (importsFiles ? "sandbox" : null),
              priority: Number.MAX_SAFE_INTEGER,
              test: (id) =>
                [FIRST, KEEP].includes(id) ||
                [OWN, SES].some((own) => realFile(fileOf(id)).startsWith(own)),
            },
            ...groups,
          ],
        },
        // Has each CommonJS module say its name as it runs.
        generatedCode: { ...options.generatedCode, profilerNames: true },
        ...(keepsMaps ? {} : { sourcemap: "hidden" }),
      };
    },
    resolveId: {
      async handler(source, importer, options) {
        if (importer === undefined) {
          const entry = await this.resolve(source, undefined, {
            ...options,
            skipSelf: true,
          });
          return entry === null ? null : `${ENTRY}${entry.id}`;
        } else if (source === KEEP && importer === FIRST) {
          return KEEP;
        } else if (source === FIRST && importer.startsWith(ENTRY)) {
          return FIRST;
        } else if (source.startsWith(PREFIX)) {
          return this.error(importsSandbox(importer, source));
        } else if (JSX_MODULES.has(source) && !importer.startsWith(JSX)) {
          const real = await this.resolve(source, importer, {
            ...options,
            skipSelf: true,
          });
          // Another plugin may have come back here for it.
          return real === null || real.id.startsWith(JSX)
            ? real
            : `${JSX}${real.id}`;
        } else {
          return null;
        }
      },
      order: "pre",
    },
    transform: (code, id) => {
      if (id === BUNDLER_RUNTIME) {
        return { code: withKeptExports(code), map: null };
      } else if (isReact(id)) {
        // JSX with a `key` after a spread calls this too. On the last line, so
        // the lines above stay where the map has them.
        return {
          code: `${code}\nexports.createElement = require(${JSON.stringify(RUNTIME)}).askingJsx(exports.createElement);`,
          map: null,
        };
      } else {
        return null;
      }
    },
    writeBundle(_options, bundle) {
      for (const output of Object.values(bundle)) {
        if (
          output.type === "chunk" &&
          written.get(output.fileName) !== output.code
        ) {
          this.error(
            `domicile-sandbox: a plugin changed ${output.fileName} after the sandbox read whose code is where`,
          );
        }
      }
    },
  };
};

/**
 * The bundler's runtime, with what each CommonJS module exports fixed for other
 * packages once it has run: all that import one share the same object.
 */
const withKeptExports = (runtime: string): string => {
  const renamed = runtime.replaceAll(
    /export var (__commonJS(?:Min)?)\b/gu,
    "var $1$open",
  );
  if (renamed.split("$open").length !== 3) {
    throw new Error(
      "domicile-sandbox: the bundler runs a CommonJS module another way",
    );
  }
  return `${renamed}
var $keep;
export var __keepWith = (keep) => {
  $keep ??= keep;
};
export var __commonJS = (modules, module) =>
  __commonJS$open(
    Object.fromEntries(
      Object.entries(modules).map(([name, run]) => [
        name,
        (exports, module, ...rest) => {
          run(exports, module, ...rest);
          $keep(module.exports, name);
        },
      ]),
    ),
    module,
  );
export var __commonJSMin = () => {
  throw new Error("domicile-sandbox: a CommonJS module without its name");
};
`;
};

/** Adds whole lines of `code` over a chunk's own, and to its map. */
export const prependLines = (
  bundle: Rollup.OutputBundle,
  chunk: Rollup.OutputChunk,
  code: string,
) => {
  const lines = ";".repeat(code.split("\n").length);
  chunk.code = `${code}\n${chunk.code}`;
  if (chunk.map !== null) {
    chunk.map.mappings = `${lines}${chunk.map.mappings}`;
  }
  const name = `${chunk.fileName}.map`;
  const map = bundle[name];
  if (map?.type === "asset") {
    // The file's own copy, which the build has already written out.
    map.source = String(map.source).replace(
      /"mappings":"/u,
      `"mappings":"${lines}`,
    );
  }
};

/** Has the page run `holder` before anything `entry` imports. */
const runFirst = (
  bundle: Rollup.OutputBundle,
  entry: Rollup.OutputChunk,
  holder: Rollup.OutputChunk,
) => {
  prependLines(
    bundle,
    entry,
    `import ${JSON.stringify(`./${holder.fileName}`)};`,
  );
};

/** Whether every file `chunk` imports has only the build's own code. */
const runsAlone = (
  chunk: Rollup.OutputChunk,
  bundle: Rollup.OutputBundle,
  unitOf: (id: string) => number,
): boolean =>
  chunk.imports.every((name) => {
    const output = bundle[name];
    return (
      output?.type === "chunk" &&
      output.moduleIds.every((id) => unitOf(id) === SANDBOX_UNIT) &&
      runsAlone(output, bundle, unitOf)
    );
  });

/**
 * The stretches of a chunk with no map, which has no package's text in it: the
 * bundler's own helpers, or only imports of other chunks.
 */
const unmappedStretches = (
  { fileName, modules }: Rollup.OutputChunk,
  unitOf: (id: string) => number,
): Stretches => {
  const written = Object.entries(modules).filter(
    ([, { renderedLength }]) => renderedLength > 0,
  );
  if (written.some(([id]) => unitOf(id) !== SANDBOX_UNIT)) {
    throw new Error(
      `domicile-sandbox: ${fileName} has no source map, which says whose code is where`,
    );
  } else {
    return written.length === 0 ? [] : [1, 1, SANDBOX_UNIT];
  }
};

/** The unit of each source of `chunk`'s map, by its index there. */
const sourceUnits = (
  { fileName, map, moduleIds }: Rollup.OutputChunk,
  directory: string,
  unitOf: (id: string) => number,
): readonly number[] => {
  const modules = new Map(moduleIds.map((id) => [fileOf(id), id]));
  const at = path.dirname(path.join(directory, fileName));
  return (map?.sources ?? []).map((source) => {
    if (source === null) {
      return NO_UNIT;
    }
    // Only a module of the chunk: a map a dependency ships names what it likes,
    // and so does a package that imports its own file.
    const id = modules.get(path.resolve(at, source));
    return id === undefined ? NO_UNIT : unitOf(id);
  });
};

/** Each unit as the page reads it. */
const unitsOf = (known: readonly Known[]): readonly Unit[] => {
  const granted = known.flatMap(({ owner }) =>
    owner.dependency ? [] : [owner.policy.dependencies ?? {}],
  );
  return known.map(({ file, owner }) => {
    if (owner.dependency) {
      const grants = owner.installed
        ? granted.flatMap((names) =>
            Object.hasOwn(names, owner.name) ? [names[owner.name]] : [],
          )
        : [];
      return {
        dependency: true,
        endpoints: [],
        name: owner.key,
        network: grants.some((grant) => grant?.network !== undefined),
        programs: [
          ...new Set(
            grants.flatMap((grant) => Object.keys(grant?.programs ?? {})),
          ),
        ],
        renderer: owner.installed && owner.name === "react-dom",
        unlimited: false,
      };
    }
    const { policy } = owner;
    const lists = ({ files }: { readonly files: object }) =>
      isListed(files, { file, owner });
    return {
      dependency: false,
      endpoints: Object.entries(policy.endpoints ?? {}).flatMap(
        ([endpoint, { files, kind }]) =>
          kind === "fetched" && (files === undefined || lists({ files }))
            ? [endpoint]
            : [],
      ),
      name: unitName({ file, owner }),
      network: policy.network !== undefined && lists(policy.network),
      programs: Object.entries(policy.programs ?? {}).flatMap(
        ([program, entry]) => (lists(entry) ? [program] : []),
      ),
      renderer: false,
      unlimited: owner.unlimited,
    };
  });
};

/**
 * A unit's name: its package, and the file too where the package's policy
 * names files, since what it grants one it doesn't grant the next.
 */
const unitName = ({ file, owner }: Known): string => {
  const { network, programs } = owner.policy;
  const named = [network, ...Object.values(programs ?? {})].some(
    (entry) => entry !== undefined && isListed(entry.files, { file, owner }),
  );
  return !owner.dependency && named
    ? `${owner.key} ${pathIn({ file, owner })}`
    : owner.key;
};

const pathIn = ({ file, owner }: Known): string =>
  path.relative(owner.root, file).split(path.sep).join("/");

/**
 * Whether a policy's `files` name a unit's: by its own path, or by its
 * source's where the package ships the compiled `dist/`.
 */
const isListed = (files: object, known: Known): boolean => {
  const at = pathIn(known);
  const source = at.replace(/^dist\/(.*)\.js$/u, "src/$1");
  return [at, `${source}.ts`, `${source}.tsx`].some((name) =>
    Object.hasOwn(files, name),
  );
};

const importsSandbox = (importer: string, source: string): string =>
  `${importer} imports the sandbox: ${source}`;

/** What the bundler has the module `id` say it is: a path, with any query. */
const bundlerName = (cwd: string, id: string): string =>
  path.relative(cwd, id).split(path.sep).join("/");

/** `file`'s real path, as a plugin may resolve a module through a link. */
const realFile = (file: string): string =>
  existsSync(file) ? realpathSync(file) : file;

/** `text` as a JavaScript string literal in ASCII. */
export const asciiLiteral = (text: string): string =>
  JSON.stringify(text).replace(
    /[\u0080-\uffff]/g,
    (character) =>
      `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
