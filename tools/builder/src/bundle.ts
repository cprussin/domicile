// Builds a user's shell entry into a module against Domicile's install.

import { existsSync } from "node:fs";
import path from "node:path";

import { noSuchImport, shellBuild } from "@domicile-desktop/sdk-vite";
import type { Plugin } from "vite";
import { build } from "vite";

import type { Found } from "./found-files";
import { findFiles } from "./found-files";
import { holdsHome } from "./home";
import { postcssConfigLoads } from "./postcss-config";
import { manganeseIn, projectOf } from "./project";
import { stylesheets } from "./stylesheets";
import { pluginsWithout, withViteConfig } from "./vite-config";

/** Imports resolved from Domicile's install instead of the user's project. */
const FROM_DOMICILE = /^(@domicile-desktop\/[^/]+|react|react-dom)(\/.*)?$/;

/** The directories of a Domicile install that hold its workspace packages. */
const PACKAGE_TREES = [
  "apps",
  "distro",
  path.join("examples", "shells", "effects"),
  "platform",
  "shells",
  "site",
  "tools",
];

/** Whether `importer` is in one of Domicile's own packages. */
export const isOurs = (domicile: string, importer: string): boolean =>
  PACKAGE_TREES.some((tree) =>
    importer.startsWith(`${path.join(domicile, tree)}${path.sep}`),
  );
/**
 * Bundle `entry` into `out/shell.js`, with its `Shell` export and styles.
 *
 * Domicile's packages and React resolve from `domicile`, not the project. This
 * gives the user's code and manganese one shared React, and keeps the SDK's
 * protocol in step with the running Domicile.
 *
 * Without `config`, the build transpiles and bundles only; packages ship
 * their CSS prebuilt. With the project's vite `config`, its plugins and
 * settings apply, and the shell's output settings here override its own.
 *
 * Returns the files it read outside `domicile` and the packages it installed.
 */
export const bundle = async (
  entry: string,
  out: string,
  domicile: string,
  config?: string,
): Promise<Found> => {
  const project = projectOf(entry, existsSync, holdsHome);
  const shell = shellBuild({ entry, workspaces: [domicile] });
  const merged = await withViteConfig(config, "build", {
    base: "./",
    build: { ...shell.build, emptyOutDir: true, outDir: out },
    logLevel: "error",
    root: project,
  });
  const found = new Map<string, string>();
  await build({
    ...merged,
    plugins: [
      findFiles(found, (file) => isOurs(domicile, file)),
      // A config that uses `shellBuild` has the shell's too, for a build that
      // takes Domicile's packages from the project.
      ...(await pluginsWithout(merged.plugins, shell.plugins)),
      fromDomicile(domicile),
      postcssConfigLoads(),
      stylesheets(project),
      ...shell.plugins,
    ],
  });
  return found;
};

/**
 * Resolve the user's imports of Domicile's packages and React from Domicile's
 * install. Imports inside Domicile's own packages resolve normally.
 */
export const fromDomicile = (domicile: string): Plugin => {
  const manganese = manganeseIn(domicile);
  const anchor = path.join(manganese, "src", "index.tsx");
  return {
    enforce: "pre",
    name: "domicile:from-domicile",
    resolveId(source, importer) {
      if (
        !FROM_DOMICILE.test(source) ||
        (importer !== undefined && isOurs(domicile, importer))
      ) {
        return null;
      } else if (source === "@domicile-desktop/manganese") {
        return anchor;
      } else {
        // Vite throws for a path a package doesn't export.
        return this.resolve(source, anchor, { skipSelf: true }).catch(() =>
          this.error(noSuchImport(source, importer ?? "The entry")),
        );
      }
    },
  };
};
