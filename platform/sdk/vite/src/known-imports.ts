import type { Plugin } from "vite";

/**
 * Fails on an import of one of Domicile's packages that names nothing, saying
 * which file has it. Vite's own errors advise making it external, which a
 * shell can't load, or name the package alone.
 */
export const knownImports = (): Plugin => ({
  enforce: "pre",
  name: "domicile:known-imports",
  // Vite's own answer to this log is its advice.
  onLog(_level, { code, exporter, id }) {
    if (
      code === "UNRESOLVED_IMPORT" &&
      id !== undefined &&
      exporter?.startsWith("@domicile-desktop/")
    ) {
      this.error(noSuchImport(exporter, id));
    }
  },
  resolveId(source, importer) {
    if (importer === undefined || !source.startsWith("@domicile-desktop/")) {
      return null;
    } else {
      // Vite throws for a path a package doesn't export. A package that isn't
      // there is null, which a plugin may ask about without importing it.
      return this.resolve(source, importer, { skipSelf: true }).catch(() =>
        this.error(noSuchImport(source, importer)),
      );
    }
  },
});

/** What is wrong with `importer`'s import of `source`, which names nothing. */
export const noSuchImport = (source: string, importer: string): string =>
  `${importer} imports "${source}", which doesn't exist. Check the spelling of the package and the path after it.`;
