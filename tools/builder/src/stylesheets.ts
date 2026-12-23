import { readFile } from "node:fs/promises";

import type { Plugin, ResolvedConfig } from "vite";
import { createIdResolver } from "vite";

import type { Language } from "./style-compilers";
import { compileStyles, RESOLVED_AS } from "./style-compilers";

/**
 * Compiles a shell's Sass and Less with the compilers its project installs,
 * and gives Vite the CSS.
 *
 * Vite isn't left to: it loads the compilers itself, and runs Less from text,
 * and the runtime sandbox refuses both. So each stylesheet gets a name that
 * ends in `.css`, in its own directory, and Vite finds nothing to compile.
 */
export const stylesheets = (project: string): Plugin => {
  const named = new Set<string>();
  let config: ResolvedConfig;
  return {
    configResolved(resolved) {
      config = resolved;
    },
    enforce: "pre",
    load(id) {
      const [file = ""] = sourceName(id).split("?");
      // Another plugin loads one inside a file of its own, such as Vue's.
      return named.has(id) &&
        !ADDRESS.test(id) &&
        languageOf(file) !== undefined
        ? readFile(file, "utf8")
        : null;
    },
    name: "domicile:stylesheets",
    async resolveId(name, importer, options) {
      const source = sourceName(name);
      if (STYLUS.test(source)) {
        // It changes built-ins, which are frozen in the builder.
        return this.error(
          `${source}: a shell can't use Stylus. Sass (\`sass-embedded\`) and Less work.`,
        );
      } else if (languageOf(source) === undefined || RAW.test(source)) {
        return null;
      } else {
        const resolved = await this.resolve(source, importer, {
          ...options,
          skipSelf: true,
        });
        if (resolved === null || resolved.external !== false) {
          return resolved;
        } else {
          const id = cssName(resolved.id);
          named.add(id);
          return { ...resolved, id };
        }
      }
    },
    async transform(text, id) {
      const language =
        named.has(id) && !ADDRESS.test(id)
          ? languageOf(sourceName(id))
          : undefined;
      if (language === undefined) {
        return null;
      } else {
        const [file = ""] = sourceName(id).split("?");
        const resolver = createIdResolver(config, RESOLVED_AS[language]);
        const { css, files } = await compileStyles({
          file,
          language,
          options: config.css.preprocessorOptions?.[language] ?? {},
          project,
          resolve: (name, from) => resolver(this.environment, name, from),
          text,
        });
        for (const used of [file, ...files]) {
          this.addWatchFile(used);
        }
        return { code: css, map: null };
      }
    },
  };
};

/** A stylesheet's extension, at the end of a module's path or its query. */
const SOURCE = /(\.module)?\.(less|sass|scss)(?=$|[?&])/;

const STYLUS = /\.styl(us)?(?=$|[?&])/;

/** What `cssName` makes of it. */
const NAMED = /\.(less|sass|scss)(\.module)?\.css(?=$|[?&])/;

/** An import of the file's own text. */
const RAW = /[?&]raw(?=$|[=&])/;

/** An import of the CSS's address: Vite then asks for the CSS by another query. */
const ADDRESS = /[?&]url(?=$|[=&])/;

/** `a.module.scss` as `a.scss.module.css`: still a CSS module to Vite. */
const cssName = (id: string): string => id.replace(SOURCE, ".$2$1.css");

/** The name `cssName` was given. Any other is left as it is. */
const sourceName = (id: string): string => id.replace(NAMED, "$2.$1");

const languageOf = (id: string): Language | undefined => {
  const language = SOURCE.exec(id)?.[2];
  switch (language) {
    case "less":
    case "sass":
    case "scss": {
      return language;
    }
    default: {
      return undefined;
    }
  }
};
