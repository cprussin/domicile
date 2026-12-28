// Reads an entry's import graph: the user's files it reaches and the packages
// it imports. The graph decides which packages to install and the cache key.

import path from "node:path";

import { reasonFor } from "./failure";

/** Read a file's text, or `undefined` if there is none. */
export type ReadFile = (file: string) => string | undefined;

/**
 * The user's file an import from `directory` names other than by its path, such
 * as by a tsconfig path, or `undefined` if it names none.
 */
export type FindFile = (
  specifier: string,
  directory: string,
) => string | undefined;

/** An entry's local files and the packages they import. */
export type Graph = {
  /** The user's files the entry reaches, by absolute path, with their text. */
  readonly files: ReadonlyMap<string, string>;
  /** Every package imported, by name: `zod`, `@domicile-desktop/sdk`. */
  readonly packages: ReadonlySet<string>;
};

/** Suffixes tried, in order, to resolve a relative import. */
const SUFFIXES = [
  "",
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".mts",
  ".json",
  "/index.ts",
  "/index.tsx",
  "/index.js",
  "/index.jsx",
];

/** The TypeScript a script's extension also names, as TypeScript has it. */
const COMPILED_FROM: ReadonlyMap<string, readonly string[]> = new Map([
  [".js", [".ts", ".tsx"]],
  [".jsx", [".tsx"]],
  [".mjs", [".mts"]],
  [".cjs", [".cts"]],
]);

/** Extensions whose imports are scanned as script. */
const SCRIPTS: ReadonlyMap<string, "ts" | "tsx" | "js" | "jsx"> = new Map([
  [".ts", "ts"],
  [".tsx", "tsx"],
  [".js", "js"],
  [".jsx", "jsx"],
  [".mjs", "js"],
  [".cjs", "js"],
  [".mts", "ts"],
  [".cts", "ts"],
]);

/** A file a script names by `new URL("./file", import.meta.url)`. */
const SCRIPT_FILE =
  /\bnew\s+URL\(\s*["'`]([^"'`$]+)["'`]\s*,\s*import\.meta\.url/g;

/** A file a stylesheet names by `url()` or `@import`. */
const STYLE_FILE = /(?:\burl\(\s*["']?|@import\s+["'])([^"')]+)/g;

/**
 * A file a Sass, Less or Stylus stylesheet may name: any quoted text or
 * `url()`, or what an unquoted import names.
 */
const COMPILED_STYLE_FILE =
  /["']([^"'\n]+)["']|\burl\(\s*([^"')]+)|@(?:import|require)\s+([^\s"'(;][^"';\n]*)/g;

/** What a compiled stylesheet's import can leave out of a file's name. */
const STYLE_SUFFIXES = [
  "",
  ".scss",
  ".sass",
  ".less",
  ".styl",
  ".stylus",
  ".css",
  "/_index.scss",
  "/_index.sass",
  "/index.scss",
  "/index.sass",
  "/index.styl",
];

/** Extensions of stylesheets that are compiled to CSS. */
const COMPILED_STYLES = new Set([
  ".less",
  ".sass",
  ".scss",
  ".styl",
  ".stylus",
]);

/**
 * Every file `entry` reaches, and every package those files import. A file is
 * reached by a relative import, by its URL in a script, or from a stylesheet.
 *
 * An import that starts with `/` is from `root`, as Vite has it, or a path a
 * plugin makes up, which names no file. Any other import is of the file `find`
 * answers, or else of a package. A file in an installed package is a leaf: what
 * it imports is that package's own. A file a build wrote leads only to others a
 * build wrote: a package may have written it, and what is reached here is
 * opened to the build.
 *
 * Throws on a relative import that names no file. The bundler would reject it
 * too, but later and less clearly.
 *
 * @param isOutput - Whether a build may have written a file.
 */
export const importGraph = (
  entry: string,
  read: ReadFile,
  isOutput: (file: string) => boolean,
  root: string = path.dirname(path.resolve(entry)),
  find: FindFile = () => undefined,
): Graph => {
  const files = new Map<string, string>();
  const packages = new Set<string>();
  const pending = [path.resolve(entry)];
  while (pending.length > 0) {
    const file = pending.pop() ?? "";
    const text = read(file);
    if (text === undefined) {
      throw new Error(`domicile-builder: no file at ${file}`);
    }
    files.set(file, text);
    const directory = path.dirname(file);
    const imports = isInstalled(root, file) ? [] : importsOf(file, text);
    const written = isOutput(file);
    for (const specifier of imports.filter(
      (one) => !(written || isRelative(one) || one.startsWith("/")),
    )) {
      const found = find(specifier, directory);
      if (found === undefined) {
        packages.add(packageOf(specifier));
      } else if (!files.has(found)) {
        pending.push(found);
      }
    }
    pending.push(
      ...[
        ...imports
          .filter(isRelative)
          .map((specifier) => resolved(directory, specifier, read)),
        ...imports
          .filter((specifier) => specifier.startsWith("/"))
          .flatMap((specifier) => {
            const file =
              fileAt(path.join(root, specifier), read) ??
              fileAt(specifier, read);
            return file === undefined ? [] : [file];
          }),
        ...(isInstalled(root, file)
          ? []
          : mentioned(file, text).filter((one) => read(one) !== undefined)),
      ].filter((found) => !files.has(found) && (!written || isOutput(found))),
    );
  }
  return { files, packages };
};

/** What the script `file` imports. Throws, saying where, if it doesn't parse. */
const importsOf = (file: string, text: string): readonly string[] => {
  const loader = SCRIPTS.get(path.extname(file));
  if (loader === undefined) {
    return [];
  } else {
    try {
      return new Bun.Transpiler({ loader })
        .scanImports(text)
        .map(({ path: specifier }) => specifier);
    } catch (failure) {
      throw new Error(reasonFor(failure, file));
    }
  }
};

/**
 * The paths `file` would use at its URLs. They may name no file: the text can
 * be in a comment, or name a package's file or a data URL.
 */
const mentioned = (file: string, text: string): readonly string[] => {
  const extension = path.extname(file);
  const named = (pattern: RegExp) =>
    [...text.matchAll(pattern)].map(([, name = ""]) =>
      path.resolve(path.dirname(file), withoutQuery(name)),
    );
  if (extension === ".css") {
    return named(STYLE_FILE);
  } else if (SCRIPTS.has(extension)) {
    return named(SCRIPT_FILE);
  } else if (COMPILED_STYLES.has(extension)) {
    return [...text.matchAll(COMPILED_STYLE_FILE)]
      .flatMap(([, quoted, url, bare = ""]) => [
        quoted ?? url ?? "",
        ...bare.split(",").map((name) => name.trim()),
      ])
      .filter((name) => name !== "")
      .flatMap((name) => {
        const { base, dir } = path.parse(
          path.resolve(path.dirname(file), withoutQuery(name)),
        );
        return [base, `_${base}`].flatMap((start) =>
          STYLE_SUFFIXES.map((suffix) => path.join(dir, `${start}${suffix}`)),
        );
      });
  } else {
    return [];
  }
};

/** One graph with every file and package of `graphs`. */
export const mergedGraph = (graphs: readonly Graph[]): Graph => ({
  files: new Map(graphs.flatMap((graph) => [...graph.files])),
  packages: new Set(graphs.flatMap((graph) => [...graph.packages])),
});

/** The package a bare specifier names: its scope and name, without a subpath. */
export const packageOf = (specifier: string): string => {
  const parts = specifier.split("/");
  return specifier.startsWith("@")
    ? parts.slice(0, 2).join("/")
    : (parts[0] ?? specifier);
};

/** Whether `file` is in a package installed in or above `root`. */
const isInstalled = (root: string, file: string): boolean =>
  path.relative(root, file).split(path.sep).includes("node_modules");

const isRelative = (specifier: string): boolean =>
  specifier.startsWith("./") || specifier.startsWith("../");

/**
 * `specifier` without the query a Vite import can end in, such as `?raw`, or
 * the fragment a stylesheet's URL can.
 */
const withoutQuery = (specifier: string): string =>
  specifier.replace(/[?#].*$/, "");

/** Resolve a relative import from `directory`. */
const resolved = (
  directory: string,
  specifier: string,
  read: ReadFile,
): string => {
  const found = fileAt(path.resolve(directory, specifier), read);
  if (found === undefined) {
    throw new Error(
      `domicile-builder: ${JSON.stringify(specifier)} from ${directory} names no file`,
    );
  }
  return found;
};

/**
 * The file an import of the path `specifier` means, trying each suffix, then
 * the TypeScript a script's name can stand for.
 */
const fileAt = (specifier: string, read: ReadFile): string | undefined => {
  const base = withoutQuery(specifier);
  const extension = path.extname(base);
  return [
    ...SUFFIXES.map((suffix) => `${base}${suffix}`),
    ...(COMPILED_FROM.get(extension) ?? []).map(
      (source) => `${base.slice(0, -extension.length)}${source}`,
    ),
  ].find((candidate) => read(candidate) !== undefined);
};
