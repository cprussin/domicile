// The app's package.json: what Electron reads to name and start an app.

import { readFile, stat } from "node:fs/promises";
import { extname, join } from "node:path";
import type { Result } from "@cprussin/option-result";
import { Err, Ok } from "@cprussin/option-result";
import { z } from "zod";

import { ELECTRON_VERSION } from "./electron/version.ts";

export type AppPackage = {
  /**
   * The app's desktop id: its `desktopName` without `.desktop`, else its
   * `name`. Its windows carry it, so the desktop matches them to the app.
   */
  readonly appId: string;
  /** Whether to import `main`, as an ES module is, as Electron tells: by its extension, then its package's type. */
  readonly esm: boolean;
  /** The script to run, absolute. */
  readonly main: string;
  readonly name: string;
  /** What the app is called: its `productName`, else its `name`. */
  readonly productName: string;
  readonly version: string;
};

const manifest = z.object({
  desktopName: z.string().optional(),
  main: z.string().default("index.js"),
  name: z.string(),
  productName: z.string().optional(),
  // Anything, as Electron only asks whether it is "module".
  type: z.unknown().optional(),
  version: z.string(),
});

/** Reads `package.json` in the app directory `app`. */
export const readAppPackage = async (
  app: string,
): Promise<Result<AppPackage, string>> => {
  const path = join(app, "package.json");
  const parsed = manifest.safeParse(JSON.parse(await readFile(path, "utf8")));
  if (parsed.success) {
    const main = await mainFile(join(app, parsed.data.main));
    return Ok({
      appId:
        parsed.data.desktopName?.replace(/\.desktop$/, "") ?? parsed.data.name,
      esm: isEsm(main, parsed.data.type),
      main,
      name: parsed.data.name,
      productName: parsed.data.productName ?? parsed.data.name,
      version: parsed.data.version,
    });
  } else {
    return Err(`${path} has no name or version`);
  }
};

/**
 * The package of an app that is the script `main` alone, with no
 * `package.json`: Electron's own name and version, as a generic Electron given
 * a script says. Imported, as Electron does, so Node tells which kind of
 * module it is.
 */
export const scriptPackage = (main: string): AppPackage => ({
  appId: "electron",
  esm: true,
  main,
  name: "electron",
  productName: "Electron",
  version: ELECTRON_VERSION,
});

const isEsm = (main: string, type: unknown) => {
  switch (extname(main)) {
    case ".mjs": {
      return true;
    }
    case ".cjs": {
      return false;
    }
    default: {
      return type === "module";
    }
  }
};

/**
 * The file `main` names, found as `require` finds it, which `import` doesn't.
 * With none there, `main` itself, whose import then fails naming it.
 */
const mainFile = async (main: string) => {
  for (const path of [main, `${main}.js`, join(main, "index.js")]) {
    if (await isFile(path)) {
      return path;
    }
  }
  return main;
};

const isFile = async (path: string) => {
  try {
    return (await stat(path)).isFile();
  } catch (error) {
    if (
      error instanceof Error &&
      "code" in error &&
      (error.code === "ENOENT" || error.code === "ENOTDIR")
    ) {
      return false;
    } else {
      throw error;
    }
  }
};
