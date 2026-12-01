/**
 * What a package's code can do beyond computing, each named as exactly as a
 * line shows it: the environment variables it reads (`env`), the programs it
 * starts (`programs`), the code it runs from a string (`eval`), the globals it
 * reaches by a computed name (`globals`), and whether it uses the network at
 * all (`network`; where to is ./endpoints). Each package's package.json policy
 * lists every one with why, and the gate refuses a line that uses one its
 * package's policy lacks. A name built at run time is listed as `{}`, by the
 * files that build one and how many lines there do; so is each `eval` and
 * `globals` use, by its exact text.
 */

import { isGenerated } from "./unreadable-code";

/** The policy keys that list what a package's code uses, entry by entry. */
export const LISTS = ["env", "programs", "eval", "globals"] as const;

export type List = (typeof LISTS)[number];

/** A list's entry for a name built at run time. */
export const COMPUTED = "{}";

/** One thing a line uses: an entry of a list, or the network. */
export type Use =
  | { readonly key: List; readonly entry: string }
  | { readonly key: "network" };

/**
 * Whether a list's entry is listed by file, with a count, rather than once
 * for the package: a name built at run time could be anything, and a call
 * that runs or reaches code by a string is approved where it is.
 */
export const byFile = (key: List, entry: string): boolean =>
  key === "eval" || key === "globals" || entry === COMPUTED;

const SCRIPT = /\.(?:ts|tsx|js|jsx|mjs|cjs)$/u;
const RUST = /\.rs$/u;
const CPP = /\.(?:cc|cpp|h|mm)$/u;
const GN = /(?:^|\/)BUILD\.gn$|\.gni$/u;
const DOCS = /\.md$/u;

/** Tests, stories, fixtures and benchmarks: run by CI, not shipped. */
export const NOT_SHIPPED =
  /(?:\.(?:test|spec|stories|fixture|bench)\.[a-z]+$|(?:^|\/)(?:tests?|__tests__|benches|fixtures|examples)\/|(?:^|\/)[a-z_]*unittest[a-z_]*\.cc$|_browsertest\.cc$)/u;

/** The website: it runs on visitors' browsers and Vercel, never on a desktop. */
export const NOT_DESKTOP = /^site\//u;

/** A line that is only a comment: `//`, `#` in GN, or a block comment's `/*` or `*`. */
export const COMMENT = /^\s*(?:\/\/|\/\*|\*|#(?!include))/u;

const NAME = "[A-Za-z_][A-Za-z0-9_]*";

/**
 * Each pattern's matches in `line`: the name its first group that matched
 * holds, or `COMPUTED` when none did.
 */
const named = (line: string, pattern: RegExp): string[] =>
  [...line.matchAll(pattern)].map(
    (match) => match.slice(1).find((group) => group !== undefined) ?? COMPUTED,
  );

const ENV: Readonly<Record<"cpp" | "rust" | "script", readonly RegExp[]>> = {
  cpp: [
    /\bgetenv\s*\(\s*(?:"([^"]+)"\s*\))?/gu,
    /\b(?:GetVar|HasVar)\s*\(\s*(?:"([^"]+)"\s*[,)])?/gu,
    /base::Environment::Create/gu,
  ],
  rust: [
    /\benv::var(?:_os)?\s*\(\s*(?:"([^"]+)"\s*\))?/gu,
    /\benv::vars(?:_os)?\b/gu,
  ],
  script: [
    new RegExp(
      `\\b(?:process\\.env|Bun\\.env|import\\.meta\\.env)\\b(?:\\s*\\??\\.\\s*(${NAME})|\\s*\\[\\s*["'](${NAME})["']\\s*\\])?`,
      "gu",
    ),
    /(?<!import\s+type\b[^"']*)["']node:process["']/gu,
  ],
};

const PROGRAM = "([\\w./+-]+)";

const PROGRAMS: Readonly<Record<"cpp" | "rust" | "script", readonly RegExp[]>> =
  {
    cpp: [/base::LaunchProcess|\bexecv?p?e?\s*\(|\bposix_spawn/gu],
    rust: [
      new RegExp(`\\bCommand::new\\s*\\(\\s*(?:"${PROGRAM}"\\s*\\))?`, "gu"),
      /\blibc::(?:fork|exec\w*|posix_spawn\w*)\b/gu,
      // Command under another name, which the pattern above would miss.
      /\bprocess::(?:\{[^}]*\b)?Command\s+as\b/gu,
    ],
    script: [
      // Started with its program first in an array: `Bun.spawn(["git", …])`,
      // `Bun.spawn({ cmd: ["git", …] })`, `processes.run(["git", …])`.
      new RegExp(
        `(?<!typeof\\s+)\\bBun\\.spawn(?:Sync)?\\b(?:\\s*(?:<[^>]*>)?\\s*\\(\\s*(?:\\{\\s*cmd\\s*:\\s*)?\\[\\s*["'\`]${PROGRAM}["'\`])?`,
        "gu",
      ),
      new RegExp(`\\bBun\\.\\$\\s*\`\\s*(?:${PROGRAM}(?=[\\s\`]))?`, "gu"),
      /\bBun\.\$(?!\s*`)/gu,
      /import\s*\{[^}]*\$[^}]*\}\s*from\s*["']bun["']/gu,
      /(?<!import\s+type\b[^"']*)["'](?:node:)?(?:child_process|worker_threads)["']/gu,
      // The SDK's: a desktop's `processes`, which starts programs on the
      // machine as the compositor, used or handed on.
      new RegExp(
        `\\bprocesses\\s*\\.\\s*(?:run|spawn|launch)\\s*\\(\\s*(?:\\[\\s*["'\`]${PROGRAM}["'\`])?`,
        "gu",
      ),
      /\.processes\b(?!\s*\.\s*(?:run|spawn|launch)\b)/gu,
      /\{[^}]*\bprocesses\b[^}]*\}\s*=/gu,
    ],
  };

/** Code run from a string, in TS and JS. */
const EVAL =
  /(?<![\w$.])eval\s*\(|(?<![\w$.:])(?:new\s+)?Function\s*\(|\bexecuteJavaScript\s*\(|\bset(?:Timeout|Interval)\s*\(\s*["'`]/u;

const GLOBALS =
  /\b(?:globalThis|window|self|global)\s*\[|Reflect\.get\s*\(\s*(?:globalThis|window|self)/u;

const NETWORK: Readonly<Record<"cpp" | "gn" | "rust" | "script", RegExp>> = {
  cpp: /#include\s+"(?:net\/|services\/network\/|content\/public\/browser\/(?:storage_partition|url_loader)|google_apis\/)/u,
  gn: /"\/\/(?:net|services\/network|google_apis)[:/"]/u,
  rust: /\b(?:TcpStream|TcpListener|UdpSocket)\b|\b(?:reqwest|hyper|ureq|isahc|surf|tungstenite|tokio_tungstenite|socket2)::|\blibc::(?:socket|connect)\b/u,
  // A module is counted where it is imported, not wherever its name is a
  // string. The global `fetch` counts called or passed on, not as a quoted
  // name, a key being declared or another object's method; the SDK's
  // `browser.fetch` counts too, also as a chained call on a line of its own.
  script:
    /(?<![\w$.'"])fetch\b(?!\s*\??\s*:)|\bbrowser\s*\.\s*fetch\b|^\s*\.fetch\s*\(|\b(?:globalThis|window|self)\.fetch\b|(?<!["'])\b(?:WebSocket|XMLHttpRequest|EventSource|RTCPeerConnection)\b(?!["'])|\bsendBeacon\b|(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|^\s*import\s+)["'](?:node:)?(?:net|http|https|http2|dgram|tls|undici|ws)["']|\bBun\.(?:connect|listen|serve|udpSocket)\b/u,
};

const languageOf = (
  path: string,
): "cpp" | "gn" | "rust" | "script" | undefined => {
  if (SCRIPT.test(path)) {
    return "script";
  } else if (RUST.test(path)) {
    return "rust";
  } else if (CPP.test(path)) {
    return "cpp";
  } else if (GN.test(path)) {
    return "gn";
  } else {
    return undefined;
  }
};

/**
 * What a line uses. Code run from a string counts in every script but
 * generated ones, tests and the website too, since CI runs them; the rest
 * counts in shipped desktop code.
 */
export const usesOf = (path: string, line: string): Use[] => {
  if (COMMENT.test(line) || DOCS.test(path) || isGenerated(path)) {
    return [];
  }
  const text = line.trim();
  const language = languageOf(path);
  const evals: Use[] =
    language === "script" && EVAL.test(line)
      ? [{ entry: text, key: "eval" }]
      : [];
  if (
    language === undefined ||
    NOT_DESKTOP.test(path) ||
    NOT_SHIPPED.test(path)
  ) {
    return evals;
  }
  const list = (key: "env" | "programs", patterns: readonly RegExp[]): Use[] =>
    [...new Set(patterns.flatMap((pattern) => named(line, pattern)))].map(
      (entry) => ({ entry, key }),
    );
  return [
    ...(language === "gn" ? [] : list("env", ENV[language])),
    ...(language === "gn" ? [] : list("programs", PROGRAMS[language])),
    ...evals,
    ...(language === "script" && GLOBALS.test(line)
      ? [{ entry: text, key: "globals" as const }]
      : []),
    ...(NETWORK[language].test(line) ? [{ key: "network" as const }] : []),
  ];
};

/** The package a file belongs to: the nearest of `roots` above it, or `.` for none. */
export const packageOf = (path: string, roots: readonly string[]): string =>
  roots
    .filter((root) => path.startsWith(`${root}/`))
    .reduce(
      (nearest, root) => (root.length > nearest.length ? root : nearest),
      ".",
    );

/** `path`'s path from the root of its package, `root`. */
export const inPackage = (path: string, root: string): string =>
  root === "." ? path : path.slice(root.length + 1);
