import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { z } from "zod";

import { importOutside } from "./import-outside";

export type Language = "less" | "sass" | "scss";

type Stylesheet = {
  file: string;
  language: Language;
  /** The vite config's `css.preprocessorOptions` for the language. */
  options: Readonly<Record<string, unknown>>;
  /** Where the compiler is installed. */
  project: string;
  /** The file an import of `name` in the file `from` is of. */
  resolve: (name: string, from: string) => Promise<string | undefined>;
  text: string;
};

type Compiled = {
  css: string;
  /** Every file it was made from. */
  files: readonly string[];
};

/** Compile `sheet` with its project's own compiler, outside the runtime sandbox. */
export const compileStyles = (sheet: Stylesheet): Promise<Compiled> => {
  switch (sheet.language) {
    case "less": {
      return compileLess(sheet);
    }
    case "sass":
    case "scss": {
      return compileSass(sheet);
    }
  }
};

const SASS_RESOLUTION = {
  conditions: ["sass", "style", "development|production"],
  extensions: [".scss", ".sass", ".css"],
  mainFields: ["sass", "style"],
  preferRelative: true,
  tryIndex: true,
  tryPrefix: "_",
};

/** How each language finds an import's file, as Vite has it. */
export const RESOLVED_AS = {
  less: {
    conditions: ["less", "style", "development|production"],
    extensions: [".less", ".css"],
    mainFields: ["less", "style"],
    preferRelative: true,
    tryIndex: false,
  },
  sass: SASS_RESOLUTION,
  scss: SASS_RESOLUTION,
};

type CompileSass = (
  text: string,
  options: Record<string, unknown>,
) => Promise<{ css: string; loadedUrls: readonly URL[] }>;

const isFunction = (value: unknown): boolean => typeof value === "function";

const sassSchema = z.object({
  compileStringAsync: z.custom<CompileSass>(isFunction),
});

const compileSass = async (sheet: Stylesheet): Promise<Compiled> => {
  // Not `sass`, which is in JavaScript: it changes built-ins, which are frozen
  // in the builder.
  const sass = sassSchema.parse(await compiler(sheet, "sass-embedded"));
  const { additionalData, importers = [], ...options } = sheet.options;
  const importer = {
    canonicalize: async (
      url: string,
      { containingUrl }: { containingUrl: URL | null },
    ) => {
      const found = await sheet.resolve(
        url.startsWith("file:") ? fileURLToPath(url) : url,
        containingUrl === null ? sheet.file : fileURLToPath(containingUrl),
      );
      return found === undefined ? null : pathToFileURL(found);
    },
    load: async (url: URL) => {
      const file = fileURLToPath(url);
      return {
        contents: await imported(file, sheet.file),
        syntax: syntaxOf(path.extname(file)),
      };
    },
  };
  const { css, loadedUrls } = await sass.compileStringAsync(
    await withAdditional(sheet, additionalData),
    {
      ...options,
      importer,
      importers: [...z.array(z.unknown()).parse(importers), importer],
      syntax: syntaxOf(`.${sheet.language}`),
      url: pathToFileURL(sheet.file),
    },
  );
  return {
    css,
    files: loadedUrls
      .filter(({ protocol }) => protocol === "file:")
      .map((url) => fileURLToPath(url)),
  };
};

const syntaxOf = (extension: string): string => {
  switch (extension) {
    case ".sass": {
      return "indented";
    }
    case ".css": {
      return "css";
    }
    default: {
      return "scss";
    }
  }
};

type LoadFile = (
  name: string,
  directory: string,
  ...rest: readonly unknown[]
) => Promise<{ contents: string; filename: string }>;

type FileManager = {
  loadFile: LoadFile;
  supports: (name: string) => boolean;
  supportsSync: () => boolean;
};

const lessSchema = z.object({
  default: z.object({
    FileManager: z.custom<new () => FileManager>(isFunction),
    render:
      z.custom<
        (
          text: string,
          options: Record<string, unknown>,
        ) => Promise<{ css: string; imports: readonly string[] }>
      >(isFunction),
  }),
});

const lessFailure = z.object({
  column: z.number().optional(),
  filename: z.string().optional(),
  line: z.number().optional(),
  message: z.string(),
});

const compileLess = async (sheet: Stylesheet): Promise<Compiled> => {
  const { default: less } = lessSchema.parse(await compiler(sheet, "less"));
  const { additionalData, plugins = [], ...options } = sheet.options;
  const files = new less.FileManager();
  const loadFile = files.loadFile.bind(files);
  files.supports = (name) => !/^(?:https?:)?\/\//.test(name);
  files.supportsSync = () => false;
  files.loadFile = async (name, directory, ...rest) => {
    const found = await sheet.resolve(name, path.join(directory, "*"));
    return found === undefined
      ? loadFile(name, directory, ...rest)
      : { contents: await imported(found, sheet.file), filename: found };
  };
  const finder = {
    install: (
      _: unknown,
      manager: { addFileManager: (files: FileManager) => void },
    ) => {
      manager.addFileManager(files);
    },
    minVersion: [3, 0, 0],
  };
  const { css, imports } = await less
    .render(await withAdditional(sheet, additionalData), {
      paths: ["node_modules"],
      ...options,
      filename: sheet.file,
      plugins: [finder, ...z.array(z.unknown()).parse(plugins)],
    })
    .catch((failure: unknown) => {
      // Less throws an object that keeps the place apart from the message.
      const { column, filename, line, message } = lessFailure.parse(failure);
      throw new Error(`${filename}:${line}:${column}: ${message}`);
    });
  return { css, files: imports };
};

/** The project's own `name`. Throws, saying how to add it, if it has none. */
const compiler = (
  { file, project }: Stylesheet,
  name: string,
): Promise<unknown> => importOutside(mainOf(file, project, name));

const mainOf = (file: string, project: string, name: string): string => {
  try {
    return Bun.resolveSync(name, project);
  } catch {
    throw new Error(
      `${file} needs \`${name}\`. Add it with \`bun add --dev ${name}\` in ${project}.`,
    );
  }
};

const additionalSchema = z
  .union([
    z.string(),
    z.custom<(text: string, file: string) => unknown>(isFunction),
  ])
  .optional();

/** The sheet's text with the vite config's `additionalData`. */
const withAdditional = async (
  { file, text }: Stylesheet,
  additional: unknown,
): Promise<string> => {
  const data = additionalSchema.parse(additional);
  if (typeof data === "function") {
    const made = await data(text, file);
    return z
      .union([z.string(), z.object({ content: z.string() })])
      .transform((made) => (typeof made === "string" ? made : made.content))
      .parse(made);
  } else {
    return `${data ?? ""}${text}`;
  }
};

/**
 * The text of `file`, which the sheet `into` imports. A `url()` of a file is
 * relative to the sheet that names it, and what it is compiled into may be in
 * another directory.
 */
const imported = async (file: string, into: string): Promise<string> => {
  const text = await readFile(file, "utf8");
  const [from, to] = [path.dirname(file), path.dirname(into)];
  return from === to
    ? text
    : text.replaceAll(
        /\b(url|data-uri)\(\s*(["']?)([^"')\s?#]+)([^"')\s]*)\2\s*\)/g,
        (whole, call: string, quote: string, name: string, query: string) =>
          !path.isAbsolute(name) && existsSync(path.join(from, name))
            ? `${call}(${quote}${path.relative(to, path.join(from, name))}${query}${quote})`
            : whole,
      );
};
