// Bundles one copy of the styling runtime Panda writes into each package.
//
// Each package has its own `styled-system/`, so a shell of fifty packages
// would hold fifty copies of `css()`, nearly all the same, and parse and run
// each at startup.

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import type { Plugin } from "vite";
import { parseAst } from "vite";

/** The directory Panda writes a package's styling runtime to. */
const STYLED_SYSTEM = `${path.sep}styled-system${path.sep}`;

/** A module of the library whose styling runtime the other packages share. */
const LIBRARY = "@domicile-desktop/sdk-component-library/pandacss-preset";

/** The file `source` leads to from `importer`, if any. */
type Resolve = (
  source: string,
  importer: string,
) => Promise<string | undefined>;

/**
 * Resolves each package's `styled-system` modules to the component library's
 * copy, or else the build's own, where that copy and all it imports are the
 * same. A package whose config changes a module keeps its own.
 *
 * It names these two, not whichever copy the build reads first, so the output
 * doesn't depend on the order files are read in.
 */
export const sharedStyling = (): Plugin => {
  let root: string;
  return {
    apply: "build",
    configResolved(config) {
      root = config.root;
    },
    enforce: "pre",
    name: "domicile:shared-styling",
    async resolveId(source, importer, options) {
      if (importer === undefined || !source.startsWith(".")) {
        return null;
      } else {
        const resolved = await this.resolve(source, importer, {
          ...options,
          skipSelf: true,
        });
        if (resolved === null) {
          return null;
        } else {
          const resolve: Resolve = async (source, importer) =>
            (await this.resolve(source, importer, { skipSelf: true }))?.id;
          const library = await resolve(LIBRARY, importer);
          const id = await sharedCopy(
            resolved.id,
            library === undefined ? [root] : [packageOf(library), root],
            resolve,
          );
          return { ...resolved, id };
        }
      }
    },
  };
};

/**
 * The first copy of module `id` in the `styled-system` of one of `packages`
 * that is the same as it, or `id` if none is or it is in no `styled-system`.
 */
const sharedCopy = async (
  id: string,
  packages: readonly string[],
  resolve: Resolve,
): Promise<string> => {
  const module = styledSystemModule(id);
  const copies =
    module === undefined
      ? []
      : packages
          .map((directory) => path.join(directory, STYLED_SYSTEM, module))
          .filter((copy) => existsSync(copy));
  for (const copy of copies) {
    if (await isSame(id, copy, resolve)) {
      return copy;
    }
  }
  return id;
};

/** `id`'s path in its `styled-system`, if it is a script in one. */
const styledSystemModule = (id: string): string | undefined => {
  const at = id.lastIndexOf(STYLED_SYSTEM);
  return at === -1 || !id.endsWith(".js")
    ? undefined
    : id.slice(at + STYLED_SYSTEM.length);
};

/** The directory of the package whose `src` holds `file`. */
const packageOf = (file: string): string => path.dirname(path.dirname(file));

/**
 * Whether modules `a` and `b` have the same text, and so do the modules they
 * import. `compared` holds the modules already under comparison, as modules
 * can import each other.
 */
const isSame = async (
  a: string,
  b: string,
  resolve: Resolve,
  compared: Set<string> = new Set(),
): Promise<boolean> => {
  if (a === b || compared.has(a)) {
    return true;
  } else {
    compared.add(a);
    const text = readFileSync(a, "utf8");
    return (
      text === readFileSync(b, "utf8") &&
      (await importSame(importsOf(text), a, b, resolve, compared))
    );
  }
};

/** Whether each of `sources` leads to the same module from `a` as from `b`. */
const importSame = async (
  sources: readonly string[],
  a: string,
  b: string,
  resolve: Resolve,
  compared: Set<string>,
): Promise<boolean> => {
  for (const source of sources) {
    const [fromA, fromB] = await Promise.all([
      resolve(source, a),
      resolve(source, b),
    ]);
    if (
      fromA === undefined ||
      fromB === undefined ||
      !(await isSame(fromA, fromB, resolve, compared))
    ) {
      return false;
    }
  }
  return true;
};

/** What a script's `import` and `export … from` statements name. */
const importsOf = (text: string): readonly string[] =>
  parseAst(text).body.flatMap((statement) =>
    "source" in statement && statement.source
      ? [String(statement.source.value)]
      : [],
  );
