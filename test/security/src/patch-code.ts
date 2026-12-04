/**
 * What the engine's patch series adds to Chromium. `git am` applies each
 * patch to the Chromium tree the engine builds on crux, so the code a patch
 * adds ships in the engine, and a build script it edits runs on crux. The
 * readers see only files in this repository, so the code inside a patch is
 * read here, file by file, the way `git apply` reads it.
 */
import type { ChangedContent } from "./changed-content";
import type { Finding } from "./finding";
import { readerOf } from "./uses";

/**
 * Every `.patch` file under the series, at any depth: `scripts/apply.sh`
 * applies what `find patches -name '*.patch'` lists.
 */
export const SERIES = new Bun.Glob("platform/core/engine/patches/**/*.patch");

/** One file a patch edits, as `git apply` reads it. */
export type PatchedFile = {
  /** Every path the section names: before and after, and a rename's. */
  readonly paths: readonly string[];
  /** The path the edit ends at. */
  readonly target: string;
  /** Each line a hunk adds, without its `+`. */
  readonly added: readonly string[];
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
  /^(?:(?:new file |new )mode (?!100644\s*$)|rename (?:from|to) |copy (?:from|to) |GIT binary patch|Binary files )/u;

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
export const patchedFiles = (text: string): PatchedFile[] => {
  const lines = text.split("\n");
  const files: {
    paths: Set<string>;
    target?: string;
    added: string[];
    headers: string[];
    hunked: boolean;
  }[] = [];
  let current: (typeof files)[number] | undefined;
  const start = () => {
    current = { added: [], headers: [], hunked: false, paths: new Set() };
    files.push(current);
    return current;
  };
  const name = (
    file: (typeof files)[number],
    raw: string,
    isTarget: boolean,
  ) => {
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
    if (git !== null) {
      const file = start();
      name(file, git[1] ?? "", false);
      name(file, git[2] ?? "", true);
      index += 1;
      continue;
    }
    if (
      line.startsWith("--- ") &&
      (lines[index + 1] ?? "").startsWith("+++ ")
    ) {
      // Inside a `diff --git` section before its first hunk, this pair names
      // the same file; anywhere else it starts a file of its own.
      const file = current !== undefined && !current.hunked ? current : start();
      name(file, line.slice(4), false);
      name(file, (lines[index + 1] ?? "").slice(4), true);
      index += 2;
      continue;
    }
    const hunk = /^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))? @@/u.exec(line);
    if (hunk !== null) {
      const file = current ?? start();
      file.hunked = true;
      let old = Number(hunk[1] ?? "1");
      let added = Number(hunk[2] ?? "1");
      index += 1;
      while (index < lines.length && (old > 0 || added > 0)) {
        const body = lines[index] ?? "";
        if (body.startsWith("+")) {
          file.added.push(body.slice(1));
          added -= 1;
        } else if (body.startsWith("-")) {
          old -= 1;
        } else if (body.startsWith("\\")) {
          // "\ No newline at end of file"
        } else {
          // Context: a space, or an empty line `git apply` reads as one.
          old -= 1;
          added -= 1;
        }
        index += 1;
      }
      continue;
    }
    if (current !== undefined) {
      const rename = /^(?:rename|copy) (?:from|to) (.*)$/u.exec(line);
      if (rename !== null) {
        // These carry no a/ or b/ prefix.
        current.paths.add(rename[1] ?? "");
        if (line.includes(" to ")) {
          current.target = rename[1] ?? "";
        }
      }
      if (RISKY_HEADER.test(line)) {
        current.headers.push(line);
      }
    }
    index += 1;
  }
  return files.flatMap(({ paths, target, added, headers }) =>
    target === undefined ? [] : [{ added, headers, paths: [...paths], target }],
  );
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

/** What the changed patches add to each Chromium file, before or after. */
const byTarget = (
  files: readonly ChangedContent[],
  side: "after" | "before",
): Map<
  string,
  { added: string[]; headers: string[]; patches: Set<string> }
> => {
  const targets = new Map<
    string,
    { added: string[]; headers: string[]; patches: Set<string> }
  >();
  for (const file of files) {
    for (const edit of patchedFiles(file[side] ?? "")) {
      const entry = targets.get(edit.target) ?? {
        added: [],
        headers: [],
        patches: new Set<string>(),
      };
      entry.added.push(...edit.added);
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
): Finding[] => {
  const series = files.filter(({ path }) => SERIES.match(path));
  const before = byTarget(series, "before");
  return [...byTarget(series, "after")].flatMap(([target, after]) => {
    const was = before.get(target);
    const lines = minus(after.added, was?.added ?? []);
    const headers = minus(after.headers, was?.headers ?? []);
    if (lines.length === 0 && headers.length === 0) {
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
    if (headers.length > 0) {
      return held(
        "It changes a Chromium file's mode, name or binary content.",
        { headers, target },
      );
    }
    const read = readerOf(target);
    if (read === undefined || target === ROOT_GN) {
      return held(
        "It adds lines to a Chromium file the gate can't read, which may run at build time on crux.",
        { lines, target },
      );
    }
    let uses: string[];
    try {
      const old = usesOf(read, target, was?.added ?? []);
      uses = minus(usesOf(read, target, after.added), old);
    } catch {
      return held("It adds code to a Chromium file the gate can't parse.", {
        lines,
        target,
      });
    }
    return uses.length > 0
      ? held(
          "It adds code to Chromium that reads the environment, starts a program, runs code from a string or uses the network.",
          { target, uses },
        )
      : [];
  });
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
  return read(target, text).map((use) => {
    let line = 0;
    while (line + 1 < starts.length && (starts[line + 1] ?? 0) <= use.at) {
      line += 1;
    }
    const entry = "entry" in use ? use.entry : "";
    return `${use.key} ${entry} @ ${(lines[line] ?? "").trim()}`;
  });
};
