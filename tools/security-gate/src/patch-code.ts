/**
 * What the engine's patch series adds to Chromium. `git am` applies each
 * patch to the Chromium tree the engine builds on crux, so the code a patch
 * adds ships in the engine, and a build script it edits runs on crux. The
 * readers see only files in this repository, so the code inside a patch is
 * read here, file by file, the way `git apply` reads it.
 */
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ChangedContent } from "./changed-content";
import type { ChangedFile } from "./changed-file";
import type { Finding } from "./finding";
import { HIDDEN } from "./hidden-text";
import type { Lexed } from "./lexed-cpp";
import { lexedTo } from "./lexed-cpp";
import { runCommand } from "./run-command";
import { GRIT_CONDITION } from "./unreadable-code";
import { CPP, GN, RUST, SCRIPT } from "./use";
import { readerOf } from "./uses";
import {
  namesUncounted,
  UNBALANCED_PLAIN as UNBALANCED_PLAIN_ENTRY,
} from "./uses-cpp";

/** The languages the gate parses in a Chromium file. */
const KNOWN_LANGUAGE = [SCRIPT, RUST, CPP, GN];

/** The series' patches: regular `.patch` files at the top of `patches/`. */
export const SERIES = new Bun.Glob("platform/core/engine/patches/*.patch");

const PATCHES = "platform/core/engine/patches/";

/**
 * Holds anything under `patches/` other than a top-level `.patch` file.
 * `build/apply.sh` hands `git am` whatever `find patches -name '*.patch'`
 * lists, and `git am` reads a directory by that name as a Maildir
 * (`0300-x.patch/cur/1`), so a patch can hide below one.
 */
export const seriesLayoutFindings = (
  files: readonly ChangedFile[],
): Finding[] =>
  files
    .flatMap(({ oldPath, path }) => [
      path,
      ...(oldPath === undefined ? [] : [oldPath]),
    ])
    .filter((path) => path.startsWith(PATCHES) && !SERIES.match(path))
    .map((path) => ({
      path,
      rule: "engine-patch-code",
      why: "It is in the engine's patch series but is not a top-level .patch file, which git am may still apply (a .patch directory is read as a Maildir).",
    }));

/**
 * The patch text `git am` applies from mail `text`: each message split out
 * with `git mailsplit` and decoded with `git mailinfo`, as `git am` does,
 * so a quoted-printable, base64 or format=flowed body is read as the diff
 * it decodes to, not as its encoding.
 */
export const mailedPatch = async (text: string): Promise<string> => {
  const directory = await mkdtemp(join(tmpdir(), "gate-patch-"));
  try {
    const mail = join(directory, "mail");
    const split = join(directory, "split");
    await writeFile(mail, text);
    await mkdir(split);
    await runCommand(["git", "mailsplit", `-o${split}`, mail]);
    const messages = await readdir(split);
    // Each patch in the series is one commit. git am reads each message on
    // its own (skipping some, and guessing -p afresh), so a file of several
    // isn't read as one text: it is held.
    if (messages.length !== 1) {
      return unreadable(text);
    }
    const patch = join(directory, "patch");
    // `git am --keep-non-patch` runs mailinfo with -b; -u re-encodes to UTF-8.
    await runCommand(
      ["git", "mailinfo", "-b", "-u", join(directory, "msg"), patch],
      await readFile(join(split, messages[0] ?? ""), "utf8"),
    );
    const decoded = await readFile(patch, "utf8");
    // Git ends a name at a NUL or a carriage return, and compilers end a
    // line at a lone carriage return, where the gate reads on: no series
    // patch has a control character but a tab, so one is held.
    // biome-ignore lint/suspicious/noControlCharactersInRegex: the point.
    return /[\u0000-\u0008\u000b-\u001f\u007f\uFFFD]/u.test(decoded)
      ? unreadable(text)
      : decoded;
  } finally {
    await rm(directory, { force: true, recursive: true });
  }
};

/**
 * `files` with each side's text replaced by the patch `git am` reads from
 * it. A side that isn't an mbox (its first line a `From `), or that `git`
 * can't read as mail, reads as text no diff can be found in, so the change
 * is held as unreadable.
 */
export const decodedSeries = async (
  files: readonly ChangedContent[],
): Promise<ChangedContent[]> =>
  Promise.all(
    files.map(async ({ after, before, path }) => {
      const decode = async (text: string | undefined) => {
        if (text === undefined) {
          return undefined;
        }
        // A side that isn't UTF-8 reached the gate with U+FFFD in place of
        // its bytes, which mailinfo would read as they are (a MIME boundary,
        // say): the series is all UTF-8, so one is held.
        if (!text.startsWith("From ") || text.includes("\uFFFD")) {
          // git am picks the mail format from the first patch's first line:
          // only an mbox (a column-0 `From `) is decoded as mailinfo
          // decodes it here. StGit or HG would read the body another way.
          return unreadable(text);
        }
        try {
          return await mailedPatch(text);
        } catch {
          return unreadable(text);
        }
      };
      const [was, is] = await Promise.all([decode(before), decode(after)]);
      return {
        path,
        ...(was === undefined ? {} : { before: was }),
        ...(is === undefined ? {} : { after: is }),
      };
    }),
  );

/**
 * What a side of a patch git can't read as mail reads as: one unparsed file,
 * named by `text`'s hash, so any other text is another change.
 */
const unreadable = (text: string): string =>
  `diff --git ?${new Bun.CryptoHasher("sha256").update(text).digest("hex")}\n`;

/** One file a patch edits, as `git apply` reads it. */
/**
 * A run of added lines next to each other in the patched file, after the
 * lines its hunk shows before it (context and added, not removed).
 */
export type Run = {
  readonly before: readonly string[];
  readonly lines: readonly string[];
};

/** A hunk's lines in order: context (` `), added (`+`) and removed (`-`). */
export type Hunk = readonly {
  readonly kind: " " | "+" | "-";
  readonly text: string;
}[];

export type PatchedFile = {
  /** Every path the section names: before and after, and a rename's. */
  readonly paths: readonly string[];
  /** The path the edit ends at. */
  readonly target: string;
  /** Each line a hunk adds, without its `+`. */
  readonly added: readonly string[];
  /** Each line a hunk removes, without its `-`. */
  readonly removed: readonly string[];
  /**
   * Each removed line that a splice on the line above it (as the file was)
   * joins on to: removing it joins that line to the next instead.
   */
  readonly spliced: readonly string[];
  /**
   * The added lines, in runs that are next to each other in the patched
   * file: a context line or another hunk ends a run, since git places each
   * hunk by its context, wherever it is in the patch.
   */
  readonly runs: readonly Run[];
  /** Each hunk, as `git apply` reads it. */
  readonly hunks: readonly Hunk[];
  /**
   * Header lines that change more than text: a mode, a rename or copy, a
   * symlink, a binary file. None of them shows as an added line.
   */
  readonly headers: readonly string[];
};

/**
 * Headers that change a file other than by its text: an executable, symlink
 * or submodule mode, a rename or copy, binary content.
 */
const RISKY_HEADER =
  /^(?:(?:new file |new )mode (?!100644\s*$)|rename |copy |GIT binary patch|(?:Binary )?[Ff]iles )/u;

/** A header that only makes a file executable. */
const EXECUTABLE = /^new (?:file )?mode 100755\s*$/u;

/** The lines git's apply.c reads in a `diff --git` header (with `---`/`+++`). */
const GIT_HEADER =
  /^(?:(?:old|new) mode |deleted file mode |new file mode |(?:rename|copy) (?:from|to) |rename (?:old|new) |(?:dis)?similarity index |index )/u;

/** A path from a header, without its quoting, timestamp or `a/`/`b/` prefix. */
const headerPath = (raw: string): string | undefined => {
  let path = raw.split("\t")[0]?.trim() ?? "";
  if (path.startsWith('"') && path.endsWith('"')) {
    path = path.slice(1, -1).replace(/\\(.)/gu, "$1");
  }
  if (path === "/dev/null" || path === "") {
    return undefined;
  }
  // `git am` applies with -p1: the first component is dropped.
  const slash = path.indexOf("/");
  return slash === -1 ? path : path.slice(slash + 1);
};

/**
 * Each file the patch text edits. A section starts at `diff --git`, or at a
 * `---`/`+++` pair outside a hunk, which `git apply` also takes. Hunks are
 * read by their line counts, as `git apply` reads them, so a `+` line is an
 * added line only where `git apply` adds it, and every one is found.
 */
/**
 * Ends a line splice the last added line in `added` ends with, where a
 * context line or another hunk comes between it and the next added line: in
 * the patched file the splice joins it to that line, not the next added one,
 * so a `// x \` would otherwise hide the next added line from the reader.
 */
const splitSplice = (added: string[]): void => {
  if (added.at(-1)?.endsWith("\\") === true) {
    added.push("");
  }
};

export const patchedFiles = (text: string): PatchedFile[] => {
  const lines = text.split("\n");
  const files: {
    paths: Set<string>;
    target?: string;
    added: string[];
    removed: string[];
    spliced: string[];
    runs: { before: string[]; lines: string[] }[];
    hunks: { kind: " " | "+" | "-"; text: string }[][];
    headers: string[];
    hunked: boolean;
    git: boolean;
  }[] = [];
  let current: (typeof files)[number] | undefined;
  const start = (git = false) => {
    current = {
      added: [],
      git,
      headers: [],
      hunked: false,
      hunks: [],
      paths: new Set(),
      removed: [],
      runs: [],
      spliced: [],
    };
    files.push(current);
    return current;
  };
  const name = (
    file: (typeof files)[number],
    raw: string,
    isTarget: boolean,
  ) => {
    // Git decodes a quoted name's escapes (`\000` ends it), which the gate
    // doesn't, so a quoted name is held. No series patch has one.
    if (raw.trimStart().startsWith('"')) {
      file.headers.push(`quoted name ${raw}`);
    }
    const path = headerPath(raw);
    if (path !== undefined) {
      file.paths.add(path);
      if (isTarget || file.target === undefined) {
        file.target = path;
      }
    }
  };
  let index = 0;
  while (index < lines.length) {
    const line = lines[index] ?? "";
    const git = /^diff --git (\S+|"[^"]*") (\S+|"[^"]*")\s*$/u.exec(line);
    if (git === null && line.startsWith("diff --git ")) {
      // Names the parser can't split (a space in a name): held whole.
      const file = start(true);
      file.target = line;
      file.headers.push(line);
      index += 1;
      continue;
    }
    if (git !== null) {
      const file = start(true);
      name(file, git[1] ?? "", false);
      name(file, git[2] ?? "", true);
      index += 1;
      continue;
    }
    if (
      current?.git === true &&
      !current.hunked &&
      (line.startsWith("--- ") || line.startsWith("+++ "))
    ) {
      // Git reads each header line of a `diff --git` section on its own, in
      // any order, and a `---` or `+++` name replaces the section's, so each
      // is a name of the file (two names are then held).
      name(current, line.slice(4), line.startsWith("+++ "));
      index += 1;
      continue;
    }
    if (
      line.startsWith("--- ") &&
      (lines[index + 1] ?? "").startsWith("+++ ")
    ) {
      // Outside a `diff --git` header, this pair starts a file of its own.
      // Git may guess another -p from such a section for the rest of the
      // patch, and ends its names at a carriage return; no series patch has
      // one, so it is held.
      const file = current !== undefined && !current.hunked ? current : start();
      file.headers.push(`not a diff --git section: ${line}`);
      name(file, line.slice(4), false);
      name(file, (lines[index + 1] ?? "").slice(4), true);
      index += 2;
      continue;
    }
    const hunk = /^@@ -(\d+)(?:,(\d+))? \+\d+(?:,(\d+))? @@/u.exec(line);
    if (hunk !== null) {
      const file = current ?? start();
      file.hunked = true;
      // A hunk with no context after line 1 appends onto a line the file
      // already has, which may lack its newline; no series patch has one.
      if (/^@@ -[1-9]\d*,0 /u.test(line)) {
        file.headers.push(line);
      }
      // A hunk with no context before its first change past line 1: git
      // places it by its trailing context alone, under whatever a line above
      // (an `#include \` say) starts; format-patch never makes one.
      const first = lines[index + 1] ?? "";
      if (
        Number(hunk[1]) > 1 &&
        (first.startsWith("+") || first.startsWith("-"))
      ) {
        file.headers.push(`no leading context: ${line}`);
      }
      let old = Number(hunk[2] ?? "1");
      let added = Number(hunk[3] ?? "1");
      let run: { before: string[]; lines: string[] } | undefined;
      const shown: string[] = [];
      const lined: { kind: " " | "+" | "-"; text: string }[] = [];
      file.hunks.push(lined);
      // The line above, as the file was: context or removed.
      let above: string | undefined;
      index += 1;
      while (index < lines.length && (old > 0 || added > 0)) {
        // A backslash with only spaces or tabs after it still splices, in
        // gcc and clang alike (with a warning a pragma can silence).
        const body = (lines[index] ?? "").replace(/\\[ \t]+$/u, "\\");
        if (body.startsWith("+")) {
          file.added.push(body.slice(1));
          if (run === undefined) {
            run = { before: [...shown], lines: [] };
            file.runs.push(run);
          }
          run.lines.push(body.slice(1));
          shown.push(body.slice(1));
          lined.push({ kind: "+", text: body.slice(1) });
          added -= 1;
        } else if (body.startsWith("-")) {
          file.removed.push(body.slice(1));
          if (above !== undefined && /\\\s*$/u.test(above)) {
            file.spliced.push(body.slice(1));
          }
          above = body.slice(1);
          lined.push({ kind: "-", text: body.slice(1) });
          old -= 1;
        } else if (body.startsWith("\\")) {
          // "\ No newline at end of file" joins the line before it to the
          // next, wherever it is; no series patch has one, so it is held.
          file.headers.push(body);
        } else {
          // Context: a space, or an empty line `git apply` reads as one.
          splitSplice(file.added);
          run = undefined;
          shown.push(body.slice(1));
          above = body.slice(1);
          lined.push({ kind: " ", text: body.slice(1) });
          old -= 1;
          added -= 1;
        }
        index += 1;
      }
      splitSplice(file.added);
      continue;
    }
    if (current !== undefined) {
      // Git takes a `\` line after a hunk's last line as part of the hunk:
      // it joins that line to whatever a later hunk adds after it.
      if (line.startsWith("\\")) {
        current.headers.push(line);
      }
      // Any other line ends a `diff --git` header, and one right after the
      // `diff --git` line makes git drop it and read what follows as a
      // traditional patch, guessing -p from it. No series patch has one.
      const last = index === lines.length - 1 && line === "";
      if (current.git && !current.hunked && !last && !GIT_HEADER.test(line)) {
        current.headers.push(`ends the header: ${line}`);
      }
      // Git also reads `rename old`/`rename new` as a rename's names.
      const rename = /^(?:rename|copy) (from|to|old|new) (.*)$/u.exec(line);
      if (rename !== null) {
        // These carry no a/ or b/ prefix.
        current.paths.add(rename[2] ?? "");
        if (rename[1] === "to" || rename[1] === "new") {
          current.target = rename[2] ?? "";
        }
      }
      if (RISKY_HEADER.test(line)) {
        current.headers.push(line);
      }
    }
    index += 1;
  }
  return files.flatMap(
    ({ paths, target, added, removed, spliced, runs, hunks, headers }) => {
      if (target === undefined) {
        return [];
      }
      // Two names without a rename or copy: git may edit either (an old name
      // that is a prefix of the new one wins), so the section is held.
      const renamed = headers.some((header) =>
        /^(?:rename|copy) /u.test(header),
      );
      return [
        {
          added,
          headers:
            paths.size > 1 && !renamed
              ? [...headers, `names ${[...paths].join(" ")}`]
              : headers,
          hunks,
          paths: [...paths],
          removed,
          runs,
          spliced,
          target,
        },
      ];
    },
  );
};

/**
 * Each state the lines above `shown` (lines a hunk shows, the run last),
 * which the gate doesn't see, can leave its first line in: plain code;
 * joined to a `//` comment by a splice; inside a block comment `shown`
 * closes; inside a raw string it closes; and, where `literal`, inside a
 * string or character literal.
 */
const startingStates = (shown: string, literal: boolean): readonly Lexed[] => [
  { in: "code" },
  { in: "line" },
  ...(shown.includes("*/") ? [{ in: "block" } as const] : []),
  ...[...shown.matchAll(/\)([^()\\\s"]{0,16})"/gu)].map(
    ([, delimiter]): Lexed => ({ delimiter: delimiter ?? "", in: "raw" }),
  ),
  ...(literal ? (['"', "'"] as const) : []).map(
    (quote): Lexed => ({ in: quote }),
  ),
];

/** `lines`, read from `state`: what puts a reader there, then the lines. */
const readFrom = (state: Lexed, lines: readonly string[]): string[] => {
  const [first = "", ...rest] = lines;
  switch (state.in) {
    case "code":
      return [...lines];
    case "line":
      return [`//${first}`, ...rest];
    case "block":
      return ["/*", ...lines];
    case "raw":
      return [`R"${state.delimiter}(`, ...lines];
    default:
      return [`${state.in}${first}`, ...rest];
  }
};

/**
 * A list entry that names a source file, a generated file or a label: what
 * a `sources`, `deps` or `inputs` list holds. A label's network reach is
 * read from its text alone. No entry starts with `-`: `-include<x>` is one.
 */
const GN_PLAIN_ENTRY =
  /^(?:|#.*|[\])}],?|"(?!-)(?:\*|(?:\/\/|\.\.?\/)?[\w./+-]*:(?:[\w-]+|\*)|\/\/[\w./+-]*|(?:\$\{?(?:root|target)_(?:gen|out)_dir\}?\/)?[\w.][\w./+-]*\.(?:cc|cpp|c|h|hh|hpp|mm|m|rs|py|txt|gn|gni|mojom|idl|proto|grd|grdp|json|json5|html|css|js|ts|png|svg|xtb))",?)\s*(?:#.*)?$/u;

/**
 * A line that starts a GN statement, read with its strings blanked and its
 * comment dropped: an assignment, a statement call, a target or template
 * block, a block's end alone or before `else`. A value call (`rebase_path(`,
 * `filter_include(`) is no statement: it may be a list's entry.
 */
const GN_STATEMENT =
  /^(?:[A-Za-z_][\w.]*\s*[-+]?=(?!=)|(?:if|foreach|template|import|assert|print|forward_variables_from|set_defaults|declare_args|not_needed)\s*\(|[A-Za-z_]\w*\s*\(.*\)\s*\{$|\}$|\}?\s*else\b.*\{$|$)/u;

/**
 * A GN run's uses, read on its own and joined to the lines its hunk shows
 * above it: a run inside a list or expression opened above (`defines = [`,
 * `"//" +`) means what the opener makes it. A run line inside a list or
 * call (seen or not: `_defines = [` feeds `defines` out of view) is held
 * unless it names a source file or a label; one where the hunk shows no
 * opener, unless it also starts a statement: it may be in a `defines`,
 * `cflags`, `libs` or `ldflags` list opened above the hunk.
 */
const gnRunUses = (
  read: NonNullable<ReturnType<typeof readerOf>>,
  target: string,
  run: Run,
  tests: Tests,
): string[] => {
  const joined = minus(
    usesOf(read, target, [...run.before, ...run.lines]),
    usesOf(read, target, run.before),
  );
  // The brackets open at each point, innermost last: what isn't shown
  // closing leaves the stack empty.
  const open: string[] = [];
  const unseen: string[] = [];
  for (const [index, line] of [...run.before, ...run.lines].entries()) {
    const trimmed = line.trim();
    const inside = open.at(-1);
    if (
      index >= run.before.length &&
      !GN_PLAIN_ENTRY.test(trimmed) &&
      (inside === "[" ||
        inside === "(" ||
        // Strings blanked and comments dropped: a `# {` is no block.
        !GN_STATEMENT.test(
          trimmed
            .replace(/"(?:[^"\\\n]|\\.)*"/gu, '""')
            .replace(/#.*/u, "")
            .trim(),
        ))
    ) {
      unseen.push(trimmed);
    }
    const text = line
      .replace(/"(?:[^"\\\n]|\\.)*"/gu, '""')
      .replace(/#.*/u, "");
    for (const char of text) {
      if ("([{".includes(char)) {
        open.push(char);
      } else if (")]}".includes(char)) {
        open.pop();
      }
    }
  }
  const known = tests === "ship" ? [] : knownTests(run, tests);
  return [
    ...minus(usesOf(read, target, run.lines), known),
    ...minus(joined, known),
    ...(unseen.length > 0
      ? [`native: added inside a list or expression: ${unseen.join("\n")}`]
      : []),
    ...(isBalanced(run.lines)
      ? []
      : [
          `native: closes or leaves open what holds the lines around it: ${run.lines.join("\n")}`,
        ]),
  ];
};

/** GN `line` without its strings and comment. */
const gnBare = (line: string): string =>
  line.replace(/"(?:[^"\\\n]|\\.)*"/gu, "").replace(/#.*/u, "");

/**
 * Whether GN `lines` close just the brackets they open: others move the lines
 * around them into another list or target, maybe a test's into what ships.
 */
const isBalanced = (lines: readonly string[]): boolean => {
  let depth = 0;
  for (const char of lines.map(gnBare).join("")) {
    if ("([{".includes(char)) {
      depth += 1;
    } else if (")]}".includes(char)) {
      depth -= 1;
      if (depth < 0) {
        return false;
      }
    }
  }
  return depth === 0;
};

/** A GN list's line that is one string, and that string's text. */
const GN_STRING_LINE = /^\s*"((?:[^"\\\n]|\\.)*)",?\s*$/u;

/** The test's code GN list line `line` names, or `undefined`. */
const testNamed = (line: string): string | undefined => {
  const name = GN_STRING_LINE.exec(line)?.[1];
  return name !== undefined && namesUncounted(name) ? name : undefined;
};

/** The use (as `usesOf` writes it) of naming test's code `name` in `line`. */
const testUse = (name: string, line: string): string =>
  `native "${name}" @ ${line.trim()}`;

/**
 * What a file's tests are to its readers: the names no test's list shows
 * (`heldTests`), or that any may ship.
 */
type Tests = ReadonlySet<string> | "ship";

/**
 * The uses (as `usesOf` writes them) a GN run's lines have only by naming a
 * test's code in a list whose lines above it, in the hunk, already do: a test
 * target's `sources`, which its `testonly = true`, out of the hunk's view,
 * keeps out of what ships. What could change that is held itself, and stops
 * these being left out (`mayShipTests`). A name in `held` shows nothing: the
 * series put it there, in a list no other name showed to be a test's.
 */
const knownTests = (
  { before, lines }: Run,
  held: ReadonlySet<string>,
): string[] => {
  // Whether each open bracket's lines above the run name a test's code,
  // innermost last; first, what no shown bracket opens.
  const tests: boolean[] = [false];
  return [...before, ...lines].flatMap((line, index) => {
    const name = testNamed(line);
    const isTest = name !== undefined;
    if (isTest && index < before.length && !held.has(name)) {
      tests[tests.length - 1] = true;
    }
    const isKnown = isTest && index >= before.length && tests.at(-1) === true;
    for (const char of gnBare(line)) {
      if ("([{".includes(char)) {
        tests.push(false);
      } else if (")]}".includes(char)) {
        tests.pop();
        if (tests.length === 0) {
          tests.push(false);
        }
      }
    }
    return isKnown ? [testUse(name, line)] : [];
  });
};

/**
 * The lines by which a change to a Chromium GN file could let what ships
 * depend on a test's target: any naming `testonly` it removes, or adds other
 * than as `testonly = true`, and any it removes that opens a `test`, or a
 * template's named as one.
 */
const shipsTests = (
  removed: readonly string[],
  added: readonly string[],
): string[] => [
  ...removed.filter((line) =>
    /(?<!\w)testonly(?!\w)|(?<!\w)\w*test\w*\s*\(/u.test(
      line.replace(/#.*/u, ""),
    ),
  ),
  ...added.filter(
    (line) =>
      /(?<!\w)testonly(?!\w)/u.test(line.replace(/#.*/u, "")) &&
      !/^\s*testonly\s*=\s*true\s*(?:#.*)?$/u.test(line),
  ),
];

/** Whether GN `text`, without its strings, opens a target's or template's block. */
const opensTarget = (text: string): boolean => {
  // Whether each open parenthesis is such a call's, innermost last.
  const calls: boolean[] = [];
  for (const [found, name, block] of text.matchAll(
    /(?<!\w)(\w+)\s*\(|\(|\)(\s*\{)?/gu,
  )) {
    if (!found.startsWith(")")) {
      calls.push(name !== undefined && name !== "if" && name !== "foreach");
    } else if (calls.pop() === true && block !== undefined) {
      return true;
    }
  }
  return false;
};

/** How many lines a run is tried up and down: more than a hunk's context. */
const SLIDES = 8;

/**
 * Whether each run of lines `hunk` adds closes just the brackets it opens,
 * or opens no target. A diff can show a block added between two others as
 * starting at the first one's `}`, which the next line repeats: moved down
 * (or up) past a line like its own first (or last), a run makes the same
 * file, so either reading of it will do.
 */
const addsWholeTargets = (hunk: Hunk): boolean => {
  const isPlain = hunk.every(({ kind }) => kind !== "-");
  const file = hunk.filter(({ kind }) => kind !== "-");
  for (let from = 0; from < file.length; from += 1) {
    let to = from;
    while (file[to]?.kind === "+") {
      to += 1;
    }
    if (to > from) {
      const at = (start: number) =>
        file.slice(start, start + to - from).map(({ text }) => text);
      const starts = [from];
      const slides = (step: 1 | -1) => {
        for (let by = 0; by < SLIDES; by += 1) {
          const start = from + by * step;
          const [out, into] =
            step === 1
              ? [file[start], file[start + to - from]]
              : [file[start + to - from - 1], file[start - 1]];
          if (into === undefined || into.text !== out?.text) {
            return;
          }
          starts.push(start + step);
        }
      };
      if (isPlain) {
        slides(1);
        slides(-1);
      }
      if (
        opensTarget(at(from).map(gnBare).join("\n")) &&
        !starts.some((start) => isBalanced(at(start)))
      ) {
        return false;
      }
      from = to;
    }
  }
  return true;
};

/**
 * Whether what a series does to a GN file may let its tests' code ship: it
 * changes which targets are tests, or opens or closes a target out of place.
 * Known from the whole series, so a later change to the file is held to it.
 */
const mayShipTests = (edits: readonly (Edits | undefined)[]): boolean =>
  edits.some(
    (each) =>
      each !== undefined &&
      (shipsTests(each.removed, each.added).length > 0 ||
        !each.hunks.every(addsWholeTargets)),
  );

/**
 * The tests' code the `runs` a series adds to a GN file name where no other
 * name shows a test's list, each held when it was added.
 */
const heldTests = (
  read: NonNullable<ReturnType<typeof readerOf>>,
  target: string,
  runs: readonly Run[],
): Set<string> => {
  const naming = runs.map((run) => ({
    run,
    uses: usesOf(read, target, run.lines),
  }));
  const held = new Set<string>();
  // What only a held name shows to be a test's is held too.
  let size = -1;
  while (held.size > size) {
    size = held.size;
    for (const { run, uses } of naming.filter((each) => each.uses.length > 0)) {
      // One that moves the lines around it may put its own in another list.
      const known = isBalanced(run.lines) ? knownTests(run, held) : [];
      for (const use of minus(uses, known)) {
        const name = /^native "((?:[^"\\]|\\.)*)" @ /u.exec(use)?.[1];
        if (name !== undefined) {
          held.add(name);
        }
      }
    }
  }
  return held;
};

/**
 * The uses a run of added lines has, read from each state the lines its hunk
 * shows before it can leave it in (see `startingStates`): hunks out of
 * order, two patches to one file, or context ending in a splice or inside a
 * comment can put it somewhere its lines read differently. Only C and C++
 * are lexed so; other runs are read as they stand.
 */
const runUses = (
  read: NonNullable<ReturnType<typeof readerOf>>,
  target: string,
  run: Run,
  tests: Tests,
): string[] => {
  if (GN.test(target)) {
    return gnRunUses(read, target, run, tests);
  }
  if (!CPP.test(target)) {
    // A script's or Rust's run below context could be inside a string or
    // template literal the file opens above it; no series patch has one.
    return [
      ...usesOf(read, target, run.lines),
      ...(run.before.length > 0 && (SCRIPT.test(target) || RUST.test(target))
        ? [`native: added inside its hunk's context: ${run.lines.join("\n")}`]
        : []),
    ];
  }
  const before = run.before.length === 0 ? "" : `${run.before.join("\n")}\n`;
  const shown = `${before}${run.lines.join("\n")}`;
  // Each state the hunk's lines can leave the run in, and, in case the
  // lexing here reads them otherwise than the compiler, each state the run
  // alone could start in. A literal is only read into an added first line,
  // or one a context line's splice joins on to: a string or directive that
  // spliced chain of context starts goes on into the run, so the chain is
  // read with the run too, from every state.
  // The chain runs back to the last shown line that ends in plain code:
  // through splices, and through block comments and raw strings, which
  // continue a directive too (the compiler reads a comment as a space).
  // From each state the context itself can start in but a `//` comment's
  // (a quote's too: the logical line above may be a `#define` whose string
  // the context closes), the earliest.
  const chainFrom = Math.min(
    ...startingStates(before, true)
      .filter((from) => from.in !== "line")
      .map((from) => {
        let at = 0;
        let state = from;
        run.before.forEach((line, index) => {
          state = lexedTo(`${line}\n`, state);
          if (state.in === "code" && !line.endsWith("\\")) {
            at = index + 1;
          }
        });
        return at;
      }),
  );
  const chain = run.before.slice(chainFrom);
  // Every line the hunk shows above the run carries on into the next: what
  // starts that directive, comment or literal is out of view.
  // A run that closes, in code, a comment or raw string it didn't open
  // closes one opened above it: in another hunk, maybe a later one or a
  // later patch's, which git places above it whatever their order.
  const text = run.lines.join("\n");
  const closesAbove =
    run.before.length > 0 &&
    [...text.matchAll(/\*\/|\)[^()\\\s"]{0,16}"/gu)].some((match) => {
      const at = lexedTo(`${before}${text.slice(0, match.index)}`, {
        in: "code",
      }).in;
      // A `*/` anywhere but in a block comment closes one opened above,
      // whatever a quote or `//` before it seems to start.
      return at === "code" || (match[0] === "*/" && at !== "block");
    });
  const unseen =
    run.before.length > 0 && (chainFrom === 0 || closesAbove)
      ? [`native: spliced onto lines above its hunk: ${text}`]
      : [];
  const starts = startingStates(
    shown,
    run.before.length === 0 || chain.length > 0,
  );
  const states = [
    ...starts,
    ...(run.before.length === 0
      ? []
      : starts.map((from) => lexedTo(before, from))),
  ];
  // Read too as the rest of a directive a comment or raw string above
  // carries on: what follows the run's first close of it, in a `#define`.
  const carried = starts.flatMap((from) => {
    let close: string | undefined;
    if (from.in === "block") {
      close = "*/";
    } else if (from.in === "raw") {
      close = `)${from.delimiter}"`;
    }
    if (close === undefined) {
      return [];
    }
    const index = run.lines.findIndex((line) => line.includes(close));
    if (index === -1) {
      return [];
    }
    const line = run.lines[index] ?? "";
    return [
      usesOf(read, target, [
        `#define DOMICILE_GATE_ABOVE(...) ${line.slice(line.indexOf(close) + close.length)}`,
        ...run.lines.slice(index + 1),
      ]),
    ];
  });
  const uses = [
    ...carried,
    ...states.map((state) => usesOf(read, target, readFrom(state, run.lines))),
    ...(chain.length === 0
      ? []
      : starts.map((state) =>
          usesOf(read, target, readFrom(state, [...chain, ...run.lines])),
        )),
  ];
  // Each use as often as the reading that finds it most often.
  return uses.reduce((all, found) => [...all, ...minus(found, all)], unseen);
};

/** How the C++ reader names brackets a text leaves open or closes. */
const UNBALANCED = "native unbalanced brackets @ ";

/** The same, where the text has no word a rule reads (`hidesInFragment`). */
const UNBALANCED_PLAIN = `native ${UNBALANCED_PLAIN_ENTRY} @ `;

/** A hunk's added and removed lines, as one entry. */
const changedText = (hunk: Hunk): string =>
  hunk
    .filter(({ kind }) => kind !== " ")
    .map(({ kind, text }) => `${kind}${text.trim()}`)
    .join(" ");

/**
 * A directive's line, and its name: its `#` (or `%:`) may follow spaces and
 * block comments, and spaces and block comments may follow it.
 */
const DIRECTIVE =
  /^(?:\s|\/\*(?:[^*]|\*(?!\/))*\*\/)*(?:#|%:)(?:\s|\/\*(?:[^*]|\*(?!\/))*\*\/)*(\w*)/u;

/**
 * What a `{` a changed line adds opens, where it names a scope: a namespace,
 * linkage, class or the like, a function (a lambda too), or a lone name (a
 * macro, `NS {`). Moving a kept line from one such scope to another, or
 * changing its parameters, changes what its names mean. A statement's block
 * (`if (a) {`) names none.
 */
const scope = (head: string): string => {
  const words = head
    .replace(/\s+/gu, " ")
    .replace(/ ?([^\w ]) ?/gu, "$1")
    .trim()
    // A label before it (`public:`, `case 1:`) names nothing.
    .replace(/^(?:(?:case\b[^:]*|\w+):(?!:))+/u, "");
  const named =
    /^(?:template<.*>)?(?:(?:typedef|inline|export) )*(?:namespace|extern|class|struct|union|enum)\b/u.test(
      words,
    ) ||
    (/^\w+$/u.test(words) && !/^(?:else|do|try)$/u.test(words));
  if (named) {
    return ` ${words}`;
  }
  return "";
};

/** A directive's text, without comments or spaces: what it tests. */
const conditionOf = (line: string): string =>
  line.replace(/\/\*(?:[^*]|\*(?!\/))*\*\/|\/\/.*$/gu, "").replace(/\s+/gu, "");

/** Each closing bracket's opener. */
const OPENER: Readonly<Record<string, string>> = {
  ")": "(",
  "]": "[",
  "}": "{",
};

/**
 * What one side of `hunk` (its context with its added or its removed lines),
 * read from `from`, leaves open at each context line and at its end: the
 * lexing state and the brackets. `undefined` where that can't be told (see
 * `movesBrackets`).
 */
const bracketTrace = (
  hunk: Hunk,
  side: "+" | "-",
  from: Lexed,
  gated: (name: string) => boolean,
): { trace: string[]; blocks: string[] } | undefined => {
  let state = from;
  let stack: string[] = [];
  // A directive's own brackets, and whether it has a changed line.
  let directive: { stack: string[]; changed: boolean } | undefined;
  // Whether the line above goes on into this one.
  let carried = false;
  // Whether that line, so far, is only spaces and comments: a `#` the
  // splice joins on to it starts a directive.
  let blank = true;
  // Whether a splice joins the line above on to this one.
  let joined = false;
  // Each context line's place, to name the brackets it opens: one a kept
  // line opens is not one an added or removed line opens.
  let kept = 0;
  // The code since the last `;`, `{` or `}`, comments read as spaces: what
  // a `{` opens.
  let head = "";
  // Each `#if` group open: the brackets open at its start and at its first
  // branch's end, whether its branches leave different ones, and whether a
  // changed line is in it.
  const groups: {
    start: string[];
    first?: string[];
    otherwise?: boolean;
    touched: boolean;
    branch: string;
    differ: boolean;
    changed: boolean;
  }[] = [];
  const trace: string[] = [];
  // Branches of an `#if` are compared by their brackets alone: each names
  // its own kept lines.
  const shape = (brackets: readonly string[]) =>
    brackets.map((entry) => entry[0]).join("");
  const mark = () => `${JSON.stringify(state)} ${stack.join(",")}`;
  // The code of each run of changed lines between kept lines.
  const blocks: string[] = [];
  let block = "";
  // The end of the last changed code line, where it ends no statement.
  let tail: string | undefined;
  for (const current of hunk) {
    const { kind, text } = current;
    if (kind !== " " && kind !== side) {
      continue;
    }
    const changed = kind !== " ";
    if (!changed) {
      blocks.push(block);
      block = "";
    }
    const opener = changed ? "+" : String(kept++);
    if (!carried) {
      blank = true;
    }
    // A changed line a splice joins on to a logical line of only spaces and
    // comments: it may be a directive the trace doesn't read as one.
    if (changed && joined && blank) {
      return undefined;
    }
    if (changed) {
      for (const group of groups) {
        group.changed = true;
      }
    } else if (!/^[\s)\]};,]*(?:\/\/.*)?$/u.test(text)) {
      // A kept line of closers alone has no names to move.
      // A kept line with a word a rule reads, with the `#if` branches it
      // is in: a moved `#endif` can disable a shadow of libc's `system`.
      const words =
        text
          .replace(/\/\*(?:[^*]|\*(?!\/))*\*\/|\/\/.*$/gu, " ")
          .match(/\w+/gu) ?? [];
      trace.push(
        words.some(gated)
          ? `${mark()} ${groups.map(({ branch }) => branch).join("|")}`
          : mark(),
      );
      // An added statement head without its braces (`if (false)`) takes
      // the next kept line as its body.
      if (tail !== undefined && words.some(gated)) {
        return undefined;
      }
      if (words.length > 0) {
        tail = undefined;
      }
    }
    // A directive may follow a block comment (`/**/ #ifdef`), even one the
    // line above opens: a changed one there can't be judged.
    if (
      changed &&
      state.in === "block" &&
      text.includes("*/") &&
      DIRECTIVE.test(text.slice(text.indexOf("*/") + 2))
    ) {
      return undefined;
    }
    if (directive === undefined && state.in === "code" && !carried) {
      const found = DIRECTIVE.exec(text);
      const name = found?.[1];
      // A changed directive whose name a splice or comment cuts short.
      if (
        changed &&
        found !== null &&
        (name === "" || /^(?:\\|\/\*)/u.test(text.slice(found[0].length)))
      ) {
        return undefined;
      }
      // An include a changed line puts in a block the hunk opens: its names
      // go in a scope the reader can't follow.
      if (
        changed &&
        /^(?:include|include_next|import)$/u.test(name ?? "") &&
        stack.some((entry) => entry.startsWith("{"))
      ) {
        return undefined;
      }
      if (name !== undefined) {
        head = "";
        directive = { changed: false, stack: [] };
        if (/^if(?:n?def)?$/u.test(name)) {
          groups.push({
            branch: conditionOf(text),
            changed,
            differ: false,
            start: [...stack],
            touched: changed,
          });
        } else if (/^(?:elif(?:n?def)?|else|endif)$/u.test(name)) {
          const group = groups.at(-1);
          if (group === undefined) {
            // Its `#if` is out of view: where it stands is compared.
            trace.push(`#${name} ${conditionOf(text)} ${stack.join(",")}`);
          } else {
            // Each branch must leave what the first leaves.
            group.differ ||=
              group.first !== undefined && shape(stack) !== shape(group.first);
            group.first ??= [...stack];
            group.touched ||= changed;
            if (name === "else") {
              group.otherwise = true;
            }
            if (name === "endif") {
              groups.pop();
              // With no `#else`, no branch may be taken: each must leave
              // what the group found.
              group.differ ||=
                group.otherwise !== true &&
                shape(group.first) !== shape(group.start);
              if (group.differ && group.changed) {
                return undefined;
              }
              stack = [...group.first];
            } else {
              group.branch = conditionOf(text);
              stack = [...group.start];
            }
          }
        }
      }
    }
    if (directive !== undefined) {
      directive.changed ||= changed;
    }
    const brackets = directive?.stack ?? stack;
    let line = " ";
    for (let at = 0; at < text.length && state.in !== "line"; at++) {
      const char = text[at] ?? "";
      const wasCode = state.in === "code";
      if (
        state.in === "code" &&
        !/\s/u.test(char) &&
        !(char === "/" && "/*".includes(text[at + 1] ?? "-")) &&
        !(char === "\\" && at === text.length - 1)
      ) {
        blank = false;
      }
      if (state.in !== "code" || "/'\"".includes(char)) {
        // Comments and literals, as `lexedTo` reads them.
        const step = lexedTo(text.slice(at, at + 2), state);
        if (state.in === "code" && (char === '"' || char === "'")) {
          const before = text.slice(0, at);
          const raw =
            char === '"' && /(?:^|[^\w])(?:u8|u|U|L)?R$/u.test(before)
              ? /^"([^()\\\s"]{0,16})\(/u.exec(text.slice(at))
              : null;
          if (raw !== null) {
            state = { delimiter: raw[1] ?? "", in: "raw" };
            at += raw[0].length - 1;
          } else if (
            char === '"' ||
            !/(?:^|[^\w.])\.?\d[\w.']*$/u.test(before) ||
            !/^\w/u.test(text[at + 1] ?? "")
          ) {
            // Not a digit separator (`1'000`).
            state = { in: char };
          }
        } else if (state.in === "code" && char === "/") {
          if (step.in === "line" || step.in === "block") {
            state = step;
            at++;
            // A comment is a space: `Fn/**/system` is two words.
            line += " ";
          }
        } else if (state.in === "block") {
          if (text.startsWith("*/", at)) {
            state = { in: "code" };
            at++;
          }
        } else if (state.in === "raw") {
          const close = `)${state.delimiter}"`;
          if (text.startsWith(close, at)) {
            state = { in: "code" };
            at += close.length - 1;
          }
        } else if (state.in === '"' || state.in === "'") {
          if (char === "\\") {
            at++;
          } else if (char === state.in) {
            state = { in: "code" };
          }
        }
      } else if ("([{".includes(char)) {
        brackets.push(`${char}${opener}${char === "{" ? scope(head) : ""}`);
      } else if (char in OPENER) {
        if (brackets.at(-1)?.[0] === OPENER[char]) {
          brackets.pop();
        } else {
          // Whoever closes a bracket opened above the hunk closes the same.
          brackets.push(char);
        }
      }
      if (wasCode && state.in === "code") {
        line += char;
      }
      if (state.in === "code") {
        // A brace or `;` inside a parameter list (`= {}`) ends no head.
        const open =
          head.split("(").length -
          head.split(")").length +
          head.split("[").length -
          head.split("]").length;
        head = ";{}".includes(char) && open <= 0 ? "" : `${head}${char}`;
      } else if (head.at(-1) !== " ") {
        head = `${head} `;
      }
    }
    if (changed) {
      block += line;
      // What the changed code ends in, where no statement ends there.
      const end = line.trim();
      if (directive === undefined && end !== "") {
        tail = /[;{}:]$/u.test(end) ? undefined : end;
      }
    } else if (
      groups.some(({ touched }) => touched) &&
      (line.match(/\w+/gu) ?? []).some(gated)
    ) {
      // A kept line with a word a rule reads, in an `#if` a changed line
      // opens or turns: a shadow of libc's `system` it disables, say.
      return undefined;
    }
    const spliced = text.endsWith("\\");
    // A changed line a splice joins on to a kept one (`#define X \`): the
    // kept line is now part of it.
    if (changed && spliced) {
      const next = hunk[hunk.indexOf(current) + 1];
      if (next !== undefined && next.kind === " ") {
        return undefined;
      }
    }
    if (
      !spliced &&
      (state.in === "line" || state.in === '"' || state.in === "'")
    ) {
      state = { in: "code" };
    }
    // A changed line that splices a logical line of only spaces and
    // comments on to the next.
    if (changed && spliced && blank) {
      return undefined;
    }
    joined = spliced;
    carried = spliced || state.in === "block" || state.in === "raw";
    // A directive ends at a line end no splice, block comment or raw string
    // carries on. A changed one may not leave a bracket open: its macro
    // would open or close a scope wherever it is used.
    if (directive !== undefined && !carried) {
      if (directive.changed && directive.stack.length > 0) {
        return undefined;
      }
      directive = undefined;
      head = "";
    }
  }
  // A group whose `#endif` is out of view: only its branches in view can be
  // compared.
  if (
    groups.some(({ changed, differ }) => changed && differ) ||
    directive?.changed === true
  ) {
    return undefined;
  }
  // A side with no lines ends its first line where it started: a `//`
  // comment or a literal no splice carries on ends there.
  if (state.in === "line" || state.in === '"' || state.in === "'") {
    state = { in: "code" };
  }
  trace.push(mark());
  blocks.push(block);
  return { blocks, trace };
};

/**
 * Whether a C or C++ hunk changes which brackets are open around a line it
 * keeps, or at its end: its added lines put context, or the rest of the
 * file, in another scope (`namespace n {` above an unchanged `#include`, a
 * `}` that moves). Each side is read from every state the lines above the
 * hunk can leave it in. Held too where that can't be told: a changed
 * directive that leaves a bracket open, a changed `#if` group whose
 * branches leave different ones, or whose `#if` or `#endif` is out of view.
 */
const movesBrackets = (
  hunk: Hunk,
  gated: (name: string) => boolean,
): boolean => {
  if (hunk.every(({ kind }) => kind === " ")) {
    return false;
  }
  const text = hunk.map(({ text }) => text).join("\n");
  // A block comment or raw string the lines above leave open only where a
  // side closes one it didn't open (as `runUses` holds a run that does):
  // `/*name=*/` closes its own.
  const sides = (["+", "-"] as const).map((side) =>
    hunk
      .filter(({ kind }) => kind === " " || kind === side)
      .map(({ text }) => text)
      .join("\n"),
  );
  const closesAbove = sides.some((side) =>
    [...side.matchAll(/\*\/|\)[^()\\\s"]{0,16}"/gu)].some((match) => {
      const at = lexedTo(side.slice(0, match.index), { in: "code" }).in;
      return at === "code" || (match[0] === "*/" && at !== "block");
    }),
  );
  return startingStates(text, true)
    .filter(({ in: at }) => closesAbove || (at !== "block" && at !== "raw"))
    .some((from) => {
      const added = bracketTrace(hunk, "+", from, gated);
      const removed = bracketTrace(hunk, "-", from, gated);
      if (added === undefined || removed === undefined) {
        return true;
      }
      // A word a rule reads in removed code: a kept line that named it may
      // now reach libc's (a parameter, local or macro that hid `system`).
      const lost = removed.blocks.some((code) =>
        (code.match(/\w+/gu) ?? []).some(gated),
      );
      return lost || added.trace.join("\n") !== removed.trace.join("\n");
    });
};

/** Chromium's root build file: it sets which scripts GN may run, and how. */

const ROOT_GN = ".gn";

/** Each line of `lines` not in `less`, as many times as it is not there. */
const minus = (lines: readonly string[], less: readonly string[]): string[] => {
  const left = new Map<string, number>();
  for (const line of less) {
    left.set(line, (left.get(line) ?? 0) + 1);
  }
  return lines.filter((line) => {
    const count = left.get(line) ?? 0;
    left.set(line, count - 1);
    return count <= 0;
  });
};

/**
 * Whether removing `line` from `target` can change how the lines after it
 * read: it opens or closes a comment or a literal that runs on to another
 * line, or ends in a splice. Code a patch adds inside a comment or a string
 * is no use to a reader, and a later patch that removes only what wraps it
 * adds nothing to read, so the code would compile unread. Removing a line
 * from the root `.gn`, which sets what GN may run, is held whatever it is.
 */
const unwraps = (target: string, line: string, added?: string): boolean => {
  if (target === ROOT_GN || /\\\s*$/u.test(line)) {
    return true;
  }
  if (CPP.test(target)) {
    return (
      line.includes("*/") ||
      // What would close a raw string, where the lines the series adds
      // (unknown, any) open one by that delimiter.
      [...line.matchAll(/\)([^()\\\s"]{0,16})"/gu)].some(
        ([, delimiter]) =>
          added === undefined || added.includes(`R"${delimiter}(`),
      ) ||
      lexedTo(`${line}\n`, { in: "code" }).in !== "code"
    );
  }
  if (RUST.test(target)) {
    // Rust's strings run on over lines, and its block comments nest.
    return /\/\*|\*\/|"/u.test(line);
  }
  if (SCRIPT.test(target)) {
    return /\/\*|\*\/|`/u.test(line);
  }
  if (GN.test(target)) {
    // An odd count of quotes leaves a string open.
    return (line.replace(/\\./gu, "").match(/"/gu) ?? []).length % 2 === 1;
  }
  // A file no reader reads: what opens or closes a comment or a string
  // that runs on over lines in the languages Chromium's build reads.
  return /\/\*|\*\/|"""|'''|<!--|-->|R"/u.test(line);
};

/** Why a removed line that `unwraps` is held. */
const UNWRAPS =
  "It removes a line that opens or closes a comment or string, or ends in a splice: code that line wrapped in Chromium would compile unread.";

/** The lines the changed patches newly remove from `target` that `unwraps`. */
const unwrappers = (
  target: string,
  after: { removed: readonly string[] },
  was: { removed: readonly string[] } | undefined,
  added?: string,
): string[] =>
  minus(after.removed, was?.removed ?? []).filter((line) =>
    unwraps(target, line, added),
  );

/**
 * Whether the changed patches newly remove a line that `unwraps`: only then
 * does `patchCodeFindings` need the rest of the series, to see whether a
 * patch adds that line.
 */
export const removesWrappers = (files: readonly ChangedContent[]): boolean => {
  const series = files.filter(({ path }) => SERIES.match(path));
  const before = byTarget(series, "before");
  return [...byTarget(series, "after")].some(
    ([target, after]) =>
      unwrappers(target, after, before.get(target)).length > 0,
  );
};

/**
 * Whether the changed patches newly add a test's code to a list of tests:
 * then `patchCodeFindings` needs the rest of the series, to see whether what
 * it does to that file lets it ship.
 */
export const gainsTests = (files: readonly ChangedContent[]): boolean => {
  const series = files.filter(({ path }) => SERIES.match(path));
  const before = byTarget(series, "before");
  const known = (edits: Edits | undefined) =>
    (edits?.runs ?? []).flatMap((run) => knownTests(run, new Set()));
  return [...byTarget(series, "after")].some(
    ([target, after]) =>
      GN.test(target) &&
      minus(known(after), known(before.get(target))).length > 0,
  );
};

/** What a series does to one Chromium file, from every patch that names it. */
type Edits = {
  added: string[];
  removed: string[];
  spliced: string[];
  runs: Run[];
  hunks: Hunk[];
  headers: string[];
  patches: Set<string>;
};

/** What the changed patches add to each Chromium file, before or after. */
const byTarget = (
  files: readonly ChangedContent[],
  side: "after" | "before",
): Map<string, Edits> => {
  const targets = new Map<string, Edits>();
  for (const file of files) {
    for (const edit of patchedFiles(file[side] ?? "")) {
      const entry = targets.get(edit.target) ?? {
        added: [],
        headers: [],
        hunks: [],
        patches: new Set<string>(),
        removed: [],
        runs: [],
        spliced: [],
      };
      entry.added.push(...edit.added);
      entry.removed.push(...edit.removed);
      entry.spliced.push(...edit.spliced);
      entry.runs.push(...edit.runs);
      entry.hunks.push(...edit.hunks);
      entry.headers.push(...edit.headers);
      entry.patches.add(file.path);
      targets.set(edit.target, entry);
    }
  }
  return targets;
};

/**
 * Holds what a changed patch newly adds to a Chromium file, when it may do
 * more than compute:
 *
 * - any line in a file no reader reads (Python, shell, `DEPS`, ...), or in
 *   the root `.gn`: these run at build time on crux, and nothing here can
 *   tell what they do;
 * - an executable, symlink or submodule mode, a rename or copy, binary data;
 * - a use the file's reader finds in the code the patches add to it that it
 *   did not find before (a new file is all added code; an edit, its added
 *   lines), or code the reader can't parse.
 *
 * Patches are compared file by file across every changed patch, so a pin
 * roll that only moves hunks, or splits a patch, adds nothing new.
 */
export const patchCodeFindings = (
  files: readonly ChangedContent[],
  unchanged: readonly ChangedContent[] = [],
): Finding[] => {
  const series = files.filter(({ path }) => SERIES.match(path));
  const before = byTarget(series, "before");
  const targets = [...byTarget(series, "after")];
  const rest = byTarget(
    unchanged.filter(({ path }) => SERIES.match(path)),
    "after",
  );
  // A removed line is read on its own: a patch that only removes adds
  // nothing for the readers below. Every reading of a patch's added lines
  // includes one from plain code, so only a comment, literal or splice the
  // series' own added lines open can hide code from it: only a line some
  // patch adds can unwrap any.
  // What any patch adds to any file: a rename takes a patch's lines on to
  // another name.
  const sides = [
    ...targets.map(([, after]) => after.added),
    ...[...before.values(), ...rest.values()].map(({ added }) => added),
  ];
  const added = new Set(sides.flat());
  // Each side's lines in order, splices joined, as a raw string's opener
  // would be read.
  const text = sides
    .map((lines) => lines.join("\n").replace(/\\\n/gu, ""))
    .join("\n");
  const unwrapping = targets.flatMap(([target, after]): Finding[] => {
    const was = before.get(target);
    // A removed line a splice above it joins on to: removing it carries
    // that splice, maybe into a string, on to the next line, whoever added
    // either.
    const spliced = CPP.test(target)
      ? minus(after.spliced, was?.spliced ?? [])
      : [];
    const removed = [
      ...unwrappers(target, after, was, text).filter(
        (line) => target === ROOT_GN || added.has(line),
      ),
      ...spliced,
    ];
    return removed.length === 0
      ? []
      : [
          {
            path: [...after.patches].sort()[0] ?? "",
            rule: "engine-patch-code",
            subject: JSON.stringify({ removed, target }),
            why: UNWRAPS,
          },
        ];
  });
  const shipping = targets.flatMap(([target, after]): Finding[] => {
    const changed = newlyShips(target, after, before.get(target));
    return changed.length === 0
      ? []
      : [
          {
            path: [...after.patches].sort()[0] ?? "",
            rule: "engine-patch-code",
            subject: JSON.stringify({
              changed,
              hunks: hunksWith(after.hunks, changed),
              target,
            }),
            why: "It changes which of Chromium's test targets what ships can depend on, whose code the gate doesn't count.",
          },
        ];
  });
  return [
    ...unwrapping,
    ...shipping,
    ...targets.flatMap(([target, after]) => {
      const was = before.get(target);
      const lines = minus(after.added, was?.added ?? []);
      const headers = minus(after.headers, was?.headers ?? []);
      if (
        HIDDEN.test(target) ||
        [...lines, ...headers].some((line) => HIDDEN.test(line))
      ) {
        // An encoded body (quoted-printable, base64) hides it, in a line or a
        // file's name, from the rule that reads the added lines as they are
        // written: refused as that is. An empty new file adds no line, but its
        // name.
        return [
          {
            path: [...after.patches].sort()[0] ?? "",
            rule: "hidden-text",
            why: "It adds a bidi control, an invisible character, or a carriage return or other line end besides a newline to a Chromium file, or to its name.",
          },
        ];
      }
      // A patch changed to stop adding a line (a comment's opener, say)
      // can uncover code it still adds: its code is read again.
      const dropped = minus(was?.added ?? [], after.added);
      if (lines.length === 0 && headers.length === 0 && dropped.length === 0) {
        return [];
      }
      const path = [...after.patches].sort()[0] ?? "";
      const held = (why: string, subject: unknown): Finding[] => [
        {
          path,
          rule: "engine-patch-code",
          subject: JSON.stringify(subject),
          why,
        },
      ];
      // A file git may write under another name, or as a link, is read by the
      // wrong reader or by none, so what it adds is part of what is held.
      const misread = after.headers.some((header) => !EXECUTABLE.test(header));
      const misreads =
        misread && (lines.length > 0 || dropped.length > 0)
          ? { dropped, lines }
          : {};
      // Each on its own: a signature of one covers none of the others.
      return [
        ...(headers.length > 0 || "lines" in misreads
          ? held(
              "It changes a Chromium file's mode, name or binary content, or names it two ways or in quotes.",
              { headers, target, ...misreads },
            )
          : []),
        ...codeFindings({
          after,
          dropped,
          held,
          lines,
          rest: rest.get(target),
          target,
          was,
        }),
      ];
    }),
  ];
};

/** What a change does to GN file `target` that `shipsTests`. */
const newlyShips = (
  target: string,
  after: Edits,
  was: Edits | undefined,
): string[] =>
  GN.test(target)
    ? shipsTests(
        [
          ...minus(after.removed, was?.removed ?? []),
          ...minus(was?.added ?? [], after.added),
        ],
        minus(after.added, was?.added ?? []),
      )
    : [];

/**
 * The whole text, context too, of each hunk that adds or removes one of
 * `lines`, or of every hunk when none does: it shows which target or list a
 * GN line is in, which the line doesn't say.
 */
const hunksWith = (
  hunks: readonly Hunk[],
  lines: readonly string[],
): string[] => {
  const wanted = new Set(lines);
  const having = hunks.filter((hunk) =>
    hunk.some(({ kind, text }) => kind !== " " && wanted.has(text)),
  );
  return (having.length > 0 ? having : hunks).map((hunk) =>
    hunk.map(({ kind, text }) => `${kind}${text}`).join("\n"),
  );
};

/** A change to the code a series adds to Chromium's `target`. */
type CodeChange = {
  readonly after: Edits;
  /** The lines it no longer adds. */
  readonly dropped: readonly string[];
  readonly held: (why: string, subject: unknown) => Finding[];
  /** The lines it adds that it didn't. */
  readonly lines: readonly string[];
  /** What the unchanged patches do to it, where they were read. */
  readonly rest: Edits | undefined;
  readonly target: string;
  readonly was: Edits | undefined;
};

/** What a change to the lines a series adds to Chromium's `target` holds. */
const codeFindings = ({
  after,
  dropped,
  held,
  lines,
  rest,
  target,
  was,
}: CodeChange): Finding[] => {
  // Only a language the gate parses: `readerOf` reads a repository file of
  // any other name as a script bun could load, but a Chromium file such as
  // DEPS, a Makefile or a shell script is no script, so its lines are held.
  const read = KNOWN_LANGUAGE.some((language) => language.test(target))
    ? readerOf(target)
    : undefined;
  if (read === undefined || target === ROOT_GN) {
    const removed = dropped.filter((line) => unwraps(target, line));
    return [
      ...(lines.length > 0
        ? held(
            "It adds lines to a Chromium file the gate can't read, which may run at build time on crux.",
            { lines, target },
          )
        : []),
      ...(removed.length > 0 ? held(UNWRAPS, { removed, target }) : []),
    ];
  }
  const conditions = minus(
    conditionsIn(after.added),
    conditionsIn(was?.added ?? []),
  );
  return [
    ...(conditions.length > 0
      ? held(
          "It adds a grit `<if expr=…>` to a Chromium file, which grit runs as Python on the build host.",
          { conditions, target },
        )
      : []),
    ...newUseFindings({
      after,
      dropped,
      held,
      lines,
      read,
      rest,
      target,
      was,
    }),
  ];
};

/**
 * The lines in `lines` that hold a grit condition's tag, whole, with those
 * after it up to a `>` outside quotes. An odd quote, such as an apostrophe in
 * a comment, reads on.
 */
const conditionsIn = (lines: readonly string[]): string[] => {
  const found: string[] = [];
  let reading = false;
  let quotes = { double: 0, single: 0 };
  for (const line of lines.flatMap((each) => each.split("\n"))) {
    if (reading || GRIT_CONDITION.test(line)) {
      found.push(line);
      quotes = {
        double: quotes.double + line.split('"').length - 1,
        single: quotes.single + line.split("'").length - 1,
      };
      reading =
        !line.includes(">") ||
        quotes.double % 2 !== 0 ||
        quotes.single % 2 !== 0;
      if (!reading) {
        quotes = { double: 0, single: 0 };
      }
    }
  }
  return found;
};

/** The uses the lines a series adds to `target` have that it didn't add before. */
const newUseFindings = ({
  after,
  dropped,
  held,
  lines,
  read,
  rest,
  target,
  was,
}: CodeChange & {
  readonly read: NonNullable<ReturnType<typeof readerOf>>;
}): Finding[] => {
  let uses: string[];
  try {
    // The added lines are read joined, as one file, and each run on its
    // own, from every state the unseen lines before it can leave: hunks
    // out of order, or two patches to one file, can put a `/*` the joined
    // lines open before an include git places above it, and a context
    // line can end in a splice or inside a comment.
    const all = (edits: Edits | undefined, tests: Tests): string[] => {
      if (edits === undefined) {
        return [];
      }
      if (!CPP.test(target)) {
        const joined = minus(
          usesOf(read, target, edits.added),
          GN.test(target) && tests !== "ship"
            ? edits.runs.flatMap((run) => knownTests(run, tests))
            : [],
        );
        const runs = edits.runs.flatMap((run) =>
          runUses(read, target, run, tests),
        );
        return [...joined, ...minus(runs, joined)];
      }
      // A run is a piece of its file, whose brackets seldom balance on
      // their own: they are judged by hunk, with its context, instead.
      // One with a word a rule reads stays held: the grammar may give up
      // on it, where only the fallback reads.
      const pieces = (found: string[]) =>
        found.filter((use) => !use.startsWith(UNBALANCED_PLAIN));
      const joined = pieces(usesOf(read, target, edits.added));
      const runs = pieces(
        edits.runs.flatMap((run) => runUses(read, target, run, tests)),
      );
      // Whether calling a name is a use, by name.
      const gatedNames = new Map<string, boolean>();
      const scopes = edits.hunks.flatMap((hunk) =>
        movesBrackets(hunk, (name) => {
          if (!/^[A-Za-z_]\w*$/u.test(name)) {
            return false;
          }
          let found = gatedNames.get(name);
          if (found === undefined) {
            found =
              read(target, `void f() { ${name}(0); }`, new Set()).length > 0;
            gatedNames.set(name, found);
          }
          return found;
        })
          ? [`${UNBALANCED}${changedText(hunk)}`]
          : [],
      );
      return [...joined, ...minus(runs, joined), ...scopes];
    };
    const moved = (edits: Edits | undefined) =>
      (edits?.runs ?? [])
        .filter(({ lines: run }) => GN.test(target) && !isBalanced(run))
        .map(({ lines: run }) => run.join("\n"));
    const tests = (edits: Edits | undefined, ships: boolean): Tests => {
      if (!GN.test(target)) {
        return new Set();
      } else if (ships || mayShipTests([edits, rest])) {
        return "ship";
      } else {
        return heldTests(read, target, [
          ...(edits?.runs ?? []),
          ...(rest?.runs ?? []),
        ]);
      }
    };
    const ships =
      newlyShips(target, after, was).length > 0 ||
      minus(moved(after), moved(was)).length > 0;
    uses = minus(all(after, tests(after, ships)), all(was, tests(was, false)));
  } catch {
    return held("It adds code to a Chromium file the gate can't parse.", {
      dropped,
      lines,
      target,
    });
  }
  return uses.length > 0
    ? held(
        "It adds code to Chromium that reads the environment, starts a program, runs code from a string, uses the network or builds code the gate doesn't count (a test's).",
        {
          ...(GN.test(target) ? { hunks: hunksWith(after.hunks, lines) } : {}),
          target,
          uses,
        },
      )
    : [];
};

/** Each use `read` finds in `lines`, as its key, entry and line's text. */
const usesOf = (
  read: NonNullable<ReturnType<typeof readerOf>>,
  target: string,
  lines: readonly string[],
): string[] => {
  if (lines.length === 0) {
    return [];
  }
  const text = lines.join("\n");
  const starts = [0];
  for (
    let at = text.indexOf("\n");
    at !== -1;
    at = text.indexOf("\n", at + 1)
  ) {
    starts.push(at + 1);
  }
  // Chromium's tree holds no workspace package, so none is uncounted.
  return read(target, text, new Set()).map((use) => {
    let line = 0;
    while (line + 1 < starts.length && (starts[line + 1] ?? 0) <= use.at) {
      line += 1;
    }
    const entry = "entry" in use ? use.entry : "";
    return `${use.key} ${entry} @ ${(lines[line] ?? "").trim()}`;
  });
};
