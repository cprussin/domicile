import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseEnv } from "node:util";

import type {
  ConfigEnv,
  InlineConfig,
  Plugin,
  PluginOption,
  UserConfig,
  UserConfigExport,
} from "vite";
import { mergeConfig, resolveConfig } from "vite";
import { z } from "zod";

import { importOutside } from "./import-outside";

const isObject = (value: unknown): boolean =>
  typeof value === "object" && value !== null;

/** What a vite config exports: a config, or what makes one. */
const exported = z.object({
  default: z.custom<UserConfigExport>(
    (value) => typeof value === "function" || isObject(value),
  ),
});

const configSchema = z.custom<UserConfig>(
  isObject,
  "a vite config must export or return an object",
);

/**
 * `ours` over what the vite config `file` exports, as Vite merges a config
 * file with its options.
 *
 * Vite isn't given the file. To load it, Vite writes it to a module of its own
 * or changes how `require` loads files, and the runtime sandbox refuses both.
 */
export const withViteConfig = async (
  file: string | undefined,
  command: ConfigEnv["command"],
  ours: UserConfig,
): Promise<InlineConfig> => {
  const mode = command === "build" ? "production" : "development";
  checkEnvFiles(ours.root ?? process.cwd(), mode);
  if (file === undefined) {
    return { ...ours, configFile: false };
  } else {
    // Sets NODE_ENV if it's unset, which Vite does before it loads a config,
    // since one may read it.
    await resolveConfig(
      { configFile: false, envDir: false },
      command,
      mode,
      mode,
    );
    const { default: config } = exported.parse(await importOutside(file));
    const made = await (typeof config === "function"
      ? config({ command, isPreview: false, isSsrBuild: false, mode })
      : config);
    return {
      ...mergeConfig(configSchema.parse(made), ours),
      configFile: false,
    };
  }
};

/** The plugins in a config's `option`, but those named as one of `others`. */
export const pluginsWithout = async (
  option: PluginOption,
  others: readonly Plugin[],
): Promise<readonly Plugin[]> => {
  const names = new Set(others.map(({ name }) => name));
  return (await flattened(option)).filter(({ name }) => !names.has(name));
};

/** The plugins in `option`, which can nest them, promise them or leave them out. */
const flattened = async (option: PluginOption): Promise<readonly Plugin[]> => {
  const plugins = await option;
  if (Array.isArray(plugins)) {
    return (await Promise.all(plugins.map(flattened))).flat();
  } else {
    return plugins ? [plugins] : [];
  }
};

/**
 * What Vite copies from the project's `.env` files into the builder's own
 * environment, which the runtime sandbox refuses.
 */
const NOT_FOR_ENV_FILES = ["NODE_ENV", "BROWSER", "BROWSER_ARGS"];

/** Throw if an `.env` file of `root` sets what a shell's can't. */
const checkEnvFiles = (root: string, mode: string): void => {
  const files = [".env", ".env.local", `.env.${mode}`, `.env.${mode}.local`]
    .map((name) => path.join(root, name))
    .filter((file) => existsSync(file));
  for (const file of files) {
    const set = parseEnv(readFileSync(file, "utf8"));
    const refused = NOT_FOR_ENV_FILES.find((name) => name in set);
    if (refused !== undefined) {
      throw new Error(
        `domicile-builder: ${file} sets ${refused}, which has no effect on a shell. Remove it.`,
      );
    }
  }
};
