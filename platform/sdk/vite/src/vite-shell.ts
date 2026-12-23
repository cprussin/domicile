// Vite config for a shell or an app module, which Domicile loads as a module
// instead of an HTML page. The build emits a fixed file name (`shell.js` by
// default), keeps the entry's exports, and inlines CSS into the module. Mistakes here give a blank or unstyled desktop
// with no error. See docs/SHELL-PACKAGING.md.
//
// CSS goes in the module to avoid a theme flash. A stylesheet `<link>` blocks
// render but module scripts are deferred, so the page would paint before the
// shell applies its theme.

import {
  existsSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
} from "node:fs";
import path from "node:path";

import type { Options } from "@domicile-desktop/sdk/options";
import type { Plugin, Rollup } from "vite";
import { z } from "zod";

import { knownImports } from "./known-imports";
import type { Link } from "./module-policies";
import { policiesFile } from "./module-policies";
import { sharedStyling } from "./shared-styling";

export { noSuchImport } from "./known-imports";

/** Vite's name for the one stylesheet it extracts from the whole build. */
const EXTRACTED = "style.css";

/**
 * Moves the CSS assets vite extracted into the entry chunk as a `<style>`. A
 * stylesheet imported by its address, with `?url`, stays a file.
 *
 * Runs in `generateBundle` with `enforce: "post"` because the CSS assets only
 * exist at that point.
 */
const cssInTheModule = (): Plugin => ({
  config: () => ({
    // One stylesheet for the whole shell. Split, a module loaded late would
    // wait for a stylesheet of its own, which is no longer there.
    build: { cssCodeSplit: false },
    // The `<style>` is the document's, beside the module, so that is what the
    // URLs in it resolve against. Those in any other stylesheet resolve
    // against its own file, as vite has them.
    experimental: {
      renderBuiltUrl: (file, { hostId, hostType }) =>
        hostType === "css" && hostId === EXTRACTED ? `./${file}` : undefined,
    },
  }),
  enforce: "post",
  generateBundle(_options, bundle) {
    const styles = stylesIn(bundle);
    if (styles.length === 0) {
      return;
    }
    const entry = Object.values(bundle).find(
      (output) => output.type === "chunk" && output.isEntry,
    );
    if (entry === undefined || entry.type !== "chunk") {
      // No entry chunk. Vite reports that better than this plugin can.
      return;
    }
    for (const { addressed, name } of styles) {
      if (!addressed) {
        delete bundle[name];
      }
    }
    // Prepend so the styles are in place before the shell reads its theme.
    const install = `${installStyles(styles.map((style) => style.css).join("\n"))}\n`;
    entry.code = `${install}${entry.code}`;
    const map = Object.values(bundle).find(
      ({ fileName }) => fileName === `${entry.fileName}.map`,
    );
    if (map?.type === "asset") {
      delete bundle[map.fileName];
      this.emitFile({
        fileName: map.fileName,
        source: movedDown(String(map.source), install.split("\n").length - 1),
        type: "asset",
      });
    }
  },
  name: "domicile:css-in-the-module",
});

/**
 * The stylesheets of `bundle` to put in the document, and whether its code also
 * names each by its address.
 */
const stylesIn = (bundle: Rollup.OutputBundle) => {
  const chunks = Object.values(bundle).filter(
    (output) => output.type === "chunk",
  );
  const addresses = new Set(
    chunks.flatMap((chunk) => [...(chunk.viteMetadata?.importedAssets ?? [])]),
  );
  const sheets = Object.entries(bundle).flatMap(([name, output]) =>
    output.type === "asset" && name.endsWith(".css")
      ? [
          {
            addressed: addresses.has(name),
            css: String(output.source),
            name,
            sources: output.originalFileNames,
          },
        ]
      : [],
  );
  const extracted = sheets.filter(({ addressed }) => !addressed);
  // Vite writes an extracted stylesheet equal to an addressed one as that one.
  const modules = new Set(
    chunks.flatMap((chunk) => Object.keys(chunk.modules)),
  );
  return extracted.length > 0
    ? extracted
    : sheets.filter(({ sources }) =>
        sources.some((source) => modules.has(source)),
      );
};

/** The source map `map`, for its module moved down by `lines`. */
const movedDown = (map: string, lines: number): string => {
  const { mappings, ...rest } = sourceMap.parse(JSON.parse(map));
  return JSON.stringify({
    ...rest,
    mappings: `${";".repeat(lines)}${mappings}`,
  });
};

/** The part of a source map read here: a `;` in `mappings` ends each line. */
const sourceMap = z.looseObject({ mappings: z.string() });

/** Code that adds `css` to the document as a `<style>`. */
const installStyles = (css: string): string =>
  [
    "(() => {",
    `  const style = document.createElement("style");`,
    `  style.textContent = ${asciiString(css)};`,
    "  document.head.append(style);",
    "})();",
  ].join("\n");

/**
 * `text` as a JavaScript string literal in ASCII, as the bundler writes the
 * rest of the module.
 */
const asciiString = (text: string): string =>
  JSON.stringify(text).replace(
    /[\u0080-\uffff]/g,
    (character) =>
      `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );

/** Options for {@link shellBuild}. */
export type ShellBuild = {
  /** The shell's entry module, relative to the config. */
  readonly entry: string;
  /** The module's file name; `shell.js` by default. An app names its own. */
  readonly fileName?: string;
  /**
   * The shell's `options` export, written to `options.json` beside the module
   * for the Settings app, as the builder does for a config's shell. See
   * `docs/WRITING-A-SHELL.md#options`.
   */
  readonly options?: Options;
  /**
   * Monorepo roots, besides those at or above the build, whose `workspaces`
   * own the files outside the build that `policies.json` grants: the
   * builder's Domicile install. See docs/PACKAGE-POLICY.md#at-run-time.
   */
  readonly workspaces?: readonly string[];
};

/**
 * The `build` and `plugins` a shell's vite config needs. Spread it into the
 * shell's own config.
 */
export const shellBuild = ({
  entry,
  fileName = "shell.js",
  options,
  workspaces = [],
}: ShellBuild) => ({
  build: {
    // Fonts go in the module with the CSS that names them: a relative URL in
    // that CSS would resolve against the document, not the asset. Other
    // assets keep vite's size rule.
    assetsInlineLimit: (file: string, _content: Buffer): true | undefined =>
      file.endsWith(".woff2") ? true : undefined,
    // No content hash, so configs and packages can name the module path.
    //
    // Keep the entry's exports. Vite's app default drops them, which removes
    // `Shell` and all code only it reaches.
    //
    // ASCII only: one character past it makes the engine hold the whole
    // module as two-byte text, twice its size, for as long as the shell runs.
    rollupOptions: {
      input: entry,
      output: { charset: "ascii" as const, entryFileNames: fileName },
      preserveEntrySignatures: "exports-only" as const,
    },
    sourcemap: true,
  },
  plugins: [
    knownImports(),
    sharedStyling(),
    cssInTheModule(),
    policiesFile(readManifest, readLinks, workspaces),
    allowedFile(),
    ...(options === undefined ? [] : [shellOptions(options)]),
  ],
});

/**
 * Writes the origins and permissions the shell's `package.json` lists, and why it
 * wants them, to a `package.json` beside the module, so the build's directory can be moved
 * without its project. See docs/SHELL-PACKAGING.md#network and
 * docs/SHELL-PERMISSIONS.md.
 */
const allowedFile = (): Plugin => {
  let root = "";
  return {
    configResolved(config) {
      root = config.root;
    },
    generateBundle() {
      const { origins, permissions, reasons } = allowedSchema.parse(
        JSON.parse(readManifest(root) ?? "{}"),
      ).domicile;
      if (origins.length > 0 || permissions !== undefined) {
        this.emitFile({
          fileName: "package.json",
          source: `${JSON.stringify({ domicile: { origins, permissions, reasons } })}\n`,
          type: "asset",
        });
      }
    },
    name: "domicile:allowed",
  };
};

/** What {@link allowedFile} reads of a `package.json`. */
const allowedSchema = z.looseObject({
  domicile: z
    .looseObject({
      origins: z.array(z.string()).default([]),
      permissions: z.array(z.string()).optional(),
      reasons: z.record(z.string(), z.string()).optional(),
    })
    .default({ origins: [] }),
});

/** `options.json`, as the builder writes it beside a shell's module. */
export const optionsAsset = (options: Options): Rollup.EmittedAsset => ({
  fileName: "options.json",
  source: `${JSON.stringify(options)}\n`,
  type: "asset",
});

/** Writes `options` to `options.json` beside the module. */
const shellOptions = (options: Options): Plugin => ({
  generateBundle() {
    this.emitFile(optionsAsset(options));
  },
  name: "domicile:shell-options",
});

/** The `package.json` in `directory`, if it has one. */
const readManifest = (directory: string): string | undefined => {
  const file = path.join(directory, "package.json");
  return existsSync(file) ? readFileSync(file, "utf8") : undefined;
};

/**
 * The links under `root`, outside `node_modules` and `.git`, and the links in
 * linked directories, each directory walked once. A link that leads nowhere
 * is left out.
 */
const readLinks = (root: string): readonly Link[] => {
  const links: Link[] = [];
  const walked = new Set<string>();
  const walk = (directory: string): void => {
    // A directory it can't read or enter, such as another user's, is left
    // out: a file only a link in it leads to then has no owner, and fails the
    // build.
    const real = readable(() => realpathSync(directory));
    if (real === undefined || walked.has(real)) {
      return;
    }
    walked.add(real);
    for (const entry of readable(() =>
      readdirSync(directory, { withFileTypes: true }),
    ) ?? []) {
      const at = path.join(directory, entry.name);
      if (entry.name === "node_modules" || entry.name === ".git") {
        continue;
      } else if (entry.isSymbolicLink()) {
        const target = readable(() => realpathSync(at));
        const linkedDirectory =
          target === undefined
            ? undefined
            : readable(() => statSync(target).isDirectory());
        if (target !== undefined && linkedDirectory !== undefined) {
          links.push({ directory: linkedDirectory, target });
          if (linkedDirectory) {
            walk(at);
          }
        }
      } else if (entry.isDirectory()) {
        walk(at);
      }
    }
  };
  walk(root);
  return links;
};

/**
 * What `read` reads, or `undefined` if it can't: the path is gone, as a link
 * that leads nowhere, or it may not read it.
 */
const readable = <T>(read: () => T): T | undefined => {
  try {
    return read();
  } catch (error) {
    if (
      error instanceof Error &&
      "code" in error &&
      ["EACCES", "ENOENT", "ENOTDIR", "ELOOP", "EPERM"].includes(
        String(error.code),
      )
    ) {
      return undefined;
    }
    throw error;
  }
};
