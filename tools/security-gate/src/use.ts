/** One use of something beyond computing, as ./uses reads it. */

/** The files each reader in ./uses parses, by language. */
export const SCRIPT = /\.(?:ts|tsx|js|jsx|mjs|cjs|mts|cts)$/u;
export const RUST = /\.rs$/u;
/**
 * C, C++ and Objective-C sources and headers, by every name gcc or clang
 * compiles as one (`-x` aside), and the names an `#include` conventionally
 * pulls in (`.inc`, `.inl`, `.ipp`, `.tcc`, `.def`): an include reads any file
 * as C++, so whatever name it is read under is read here.
 */
export const CPP =
  /\.(?:c|cc|cp|cpp|cxx|c\+\+|h|hh|hp|hpp|hxx|h\+\+|inc|inl|ipp|tcc|def|m|mm|mi|mii|ii|i)$/iu;
/**
 * Whether the C++ reader reads `path` as code. An include file or
 * preprocessed output (`.inc`, `.def`, `.i`, `.ii`, `.mi`, `.mii`) is C++
 * only when a C++ file includes it: NASM, X-macro tables and other tools read
 * those names as their own languages, so they are held rather than read. So
 * is a C-family name under `build/args/`, which GN's `import()` reads as GN.
 */
export const readAsCode = (path: string): boolean =>
  CPP.test(path) &&
  !/\.(?:inc|def|i|ii|mi|mii)$/iu.test(path) &&
  !/(?:^|\/)build\/args\//u.test(path);
/** GN files, and anything under an args directory, which `import()` reads whatever its name. */
export const GN = /\.gni?$|(?:^|\/)build\/args\//u;

/** Whether one of the readers in ./uses parses `path`. */
export const parsed = (path: string): boolean =>
  [SCRIPT, RUST, CPP, GN].some((pattern) => pattern.test(path));

/**
 * The policy lists whose entries are code, each use's source: what runs a
 * string as code (`eval`), and the uses the gate can't follow far enough to
 * bound, by what they do.
 */
export const CODE_LISTS = [
  "eval",
  "exposesHost",
  "loadsCode",
  "native",
  "patchesShared",
  "reflection",
] as const;

/** A policy list whose entries are code. */
export type CodeList = (typeof CODE_LISTS)[number];

/** Whether `list` is one whose entries are code. */
export const isCodeList = (list: string): list is CodeList =>
  (CODE_LISTS as readonly string[]).includes(list);

/** The policy lists that name what a package uses. */
export type List = "env" | "programs" | "globals" | CodeList;

/** The entry for a name built at run time. */
export const COMPUTED = "{}";

/**
 * One use, at the offset in its file where it starts. A list's `entry` is the
 * name (or `{}`); a code list's or `globals` entry is the call or access itself,
 * its whitespace collapsed, so a formatter can't change it.
 */
export type Use =
  | { readonly key: List; readonly entry: string; readonly at: number }
  | { readonly key: "network"; readonly at: number };

/**
 * Whether a string names a file of the environment: `/proc/self/environ`,
 * `/proc/<pid>/environ`, or the `environ` a path is joined with. Reading one
 * reads every variable, as `{}`.
 */
export const namesEnviron = (text: string): boolean =>
  /(?:^|\/)environ(?!\w)/u.test(text);

/**
 * A string literal's text with its escapes decoded, as C, C++ and Rust read
 * them: a two-digit `\x` escape, `\u{72}`, `\u0072`, `\162`, `\n` and the like. Enough to
 * read a path someone spelled with escapes so a line match would miss it.
 */
export const unescaped = (body: string): string =>
  body.replace(
    /\\(?:x([\da-fA-F]{1,2})|u\{([\da-fA-F]{1,6})\}|u([\da-fA-F]{4})|U([\da-fA-F]{8})|([0-7]{1,3})|\r?\n\s*|(.))/gu,
    (
      _whole: string,
      hex?: string,
      braced?: string,
      short?: string,
      long?: string,
      octal?: string,
      other?: string,
    ) => {
      const code = Number.parseInt(hex ?? braced ?? short ?? long ?? "", 16);
      if (!Number.isNaN(code)) {
        return code <= 0x10_ff_ff ? String.fromCodePoint(code) : "";
      } else if (octal !== undefined) {
        return String.fromCodePoint(Number.parseInt(octal, 8));
      } else if (other === undefined) {
        // A line continuation: the break and the next line's indent go.
        return "";
      }
      return ESCAPES.get(other) ?? other;
    },
  );

/** What a one-letter escape stands for. */
const ESCAPES = new Map([
  ["n", "\n"],
  ["r", "\r"],
  ["t", "\t"],
]);

/** A string literal's text between its quotes, whatever its prefix. */
export const quoted = (text: string): string =>
  text.slice(text.indexOf('"') + 1, text.lastIndexOf('"'));

/** `source` with its whitespace collapsed: an eval or global entry's text. */
export const collapsed = (source: string): string =>
  source.replace(/\s+/gu, " ").trim();

/** A line pattern, read where a grammar can't: what each match uses. */
export type LinePattern = {
  readonly pattern: RegExp;
  readonly use: (match: RegExpExecArray, at: number) => Use;
};

/** Each use `patterns` find in `text`, which starts at `offset` in its file. */
export const patternUses = (
  patterns: readonly LinePattern[],
  text: string,
  offset: number,
): Use[] =>
  patterns.flatMap(({ pattern, use }) =>
    [...text.matchAll(pattern)].map((match) =>
      use(match, offset + match.index),
    ),
  );
