/**
 * The top of what `approve` shows: for each held file, in plain words, what a
 * malicious change there could do and what to look for, then facts read from
 * the diff itself, never from the pull request's own words: a file changed in
 * a way its lines don't count (moved, deleted, its mode, binary); every
 * removed or changed line; and the added lines that name a secret, a permission, a trigger, the network
 * and the like. It never says a file is safe. Display only: what is held, and what an approval
 * signs, are decided elsewhere.
 */
import type { Finding } from "./finding";
import type { SensitiveKind } from "./sensitive-paths";
import { KINDS, sensitiveKindOf } from "./sensitive-paths";

/** One line of a diff, at its line number in the file's old or new side. */
export type DiffLine = {
  readonly line: number;
  readonly sign: "+" | "-";
  readonly text: string;
};

/** The added and removed lines of one file's `git diff`, with their line numbers. */
export const diffLines = (diff: string): DiffLine[] => {
  const lines: DiffLine[] = [];
  let old = 0;
  let now = 0;
  let inHunk = false;
  for (const line of diff.split("\n")) {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/u.exec(line);
    if (hunk !== null) {
      old = Number(hunk[1]);
      now = Number(hunk[2]);
      inHunk = true;
    } else if (!inHunk) {
      // The file's header, before its first hunk.
    } else if (line.startsWith("+")) {
      lines.push({ line: now, sign: "+", text: line.slice(1) });
      now += 1;
    } else if (line.startsWith("-")) {
      lines.push({ line: old, sign: "-", text: line.slice(1) });
      old += 1;
    } else if (line.startsWith(" ")) {
      old += 1;
      now += 1;
    }
  }
  return lines;
};

/**
 * Whether a file's diff changes it in a way its lines don't count: a rename,
 * copy, deletion, mode change, binary change or new link (or submodule), or
 * no hunk at all (or no diff
 * found for it). The summary never reassures about such a file.
 */
export const uncountable = (diff: string): boolean =>
  diff === "" ||
  !/^@@ /mu.test(diff) ||
  /^(?:rename from |copy from |deleted file mode |old mode |new mode |Binary files |new file mode (?!100644$|100755$))/mu.test(
    diff.split(/^@@ /mu)[0] ?? "",
  );

/**
 * What an added line names that a malicious CI or tooling change would need,
 * by label. A start for the reader, never all of it: the diff is still shown.
 */
export const PATTERNS: readonly {
  readonly label: string;
  readonly test: RegExp;
}[] = [
  {
    label: "secret or token",
    test: /\bsecrets\.|_TOKEN\b|\btoken\b|\bpassword\b|private[_-]?key|\bgpg\b/iu,
  },
  { label: "permission", test: /^\s*permissions\s*:|:\s*write\b|\bsudo\b/u },
  {
    label: "trigger",
    test: /^\s*(?:on|pull_request(?:_target)?|workflow_run|workflow_dispatch|workflow_call|schedule|push|issue_comment|repository_dispatch)\s*:/u,
  },
  {
    label: "action or runner",
    test: /\buses\s*:|\bruns-on\s*:|^\s*environment\s*:/u,
  },
  {
    label: "network",
    test: /\b(?:curl|wget|nc|ssh|scp|rsync)\b|\bgh\s+(?:api|release|pr|repo)\b|\bgit\s+(?:push|clone|fetch|remote)\b|\bfetch\(|https?:\/\//u,
  },
  {
    label: "CI environment write",
    test: /\bGITHUB_(?:ENV|PATH|OUTPUT|STEP_SUMMARY)\b/u,
  },
  {
    label: "code run from text",
    test: /\beval\b|(?:^|[;&|]\s*)(?:source|\.)\s+\S|\b(?:ba)?sh\s+-c\b|\bnew Function\b/u,
  },
];

/** How many removed lines `approve` lists before it points at the diffs. */
const SHOWN_REMOVALS = 200;

/** Lines through `show`, as `path:line  text`, at most `limit` of them. */
const listed = (
  lines: readonly { path: string; line: DiffLine }[],
  show: (text: string) => string,
  limit: number,
): string[] => [
  ...lines
    .slice(0, limit)
    .map(
      ({ line, path }) =>
        `${show(`${path}:${line.line}`)}  ${show(line.text.trim())}`,
    ),
  ...(lines.length > limit
    ? [`… and ${lines.length - limit} more, in the diffs below`]
    : []),
];

/** The added lines of `paths` that `PATTERNS` find, by label. */
const added = (
  paths: readonly string[],
  linesOf: (path: string) => DiffLine[],
  show: (text: string) => string,
): string[] =>
  PATTERNS.flatMap(({ label, test }) => {
    const hits = paths.flatMap((path) =>
      linesOf(path)
        .filter((line) => line.sign === "+" && test.test(line.text))
        .map((line) => ({ line, path })),
    );
    return hits.length === 0
      ? []
      : [
          `Added lines naming a ${label} (${hits.length}):`,
          ...listed(hits, show, 20).map((line) => `  + ${line}`),
        ];
  });

/** One kind's facts, as lines without color but what `paint` adds. */
const kindFacts = (
  kind: SensitiveKind,
  paths: readonly string[],
  linesOf: (path: string) => DiffLine[],
  diffOf: (path: string) => string,
  show: (text: string) => string,
): string[] => {
  const odd = paths.filter((path) => uncountable(diffOf(path)));
  const oddFacts =
    odd.length === 0
      ? []
      : [
          `Changed in a way these counts miss (renamed, deleted, mode or binary): read ${odd.length === 1 ? "its" : "their"} diff${odd.length === 1 ? "" : "s"}:`,
          ...odd.map((path) => `  ! ${show(path)}`),
        ];
  const count = (sign: "+" | "-") =>
    paths.reduce(
      (sum, path) =>
        sum + linesOf(path).filter((line) => line.sign === sign).length,
      0,
    );
  const removed = paths.flatMap((path) =>
    linesOf(path)
      .filter((line) => line.sign === "-")
      // A blank line too: in a shell script, one after a `\` changes what runs.
      .map((line) => ({
        line:
          line.text.trim() === "" ? { ...line, text: "(a blank line)" } : line,
        path,
      })),
  );
  const found = added(paths, linesOf, show);
  return [
    `+${count("+")} −${count("-")} lines in ${paths.length} file${paths.length === 1 ? "" : "s"}.`,
    ...oddFacts,
    // Removals first, for every kind: a check, guard or step taken out.
    ...(removed.length === 0 && odd.length === 0
      ? ["No line is removed or changed."]
      : []),
    ...(removed.length === 0
      ? []
      : [
          `Removed or changed (${removed.length}):`,
          ...listed(removed, show, SHOWN_REMOVALS).map((line) => `  − ${line}`),
        ]),
    ...(found.length === 0 && kind !== "enforcement" && kind !== "host-power"
      ? [
          "No added line matched what this summary looks for: read the added lines in the diffs below.",
        ]
      : found),
  ];
};

/** A listed line, red when removed and green when added. */
const colored = (
  line: string,
  paint: (codes: string, text: string) => string,
): string => {
  if (line.startsWith("  − ") || line.startsWith("  ! ")) {
    return paint("31", line);
  } else if (line.startsWith("  + ")) {
    return paint("32", line);
  } else {
    return line;
  }
};

/**
 * The risk summary of `held`'s sensitive-path findings: by kind, what a
 * malicious change could do, what to look for, and the facts from `diffs`.
 * `show` makes the pull request's text safe to print; `paint` colors.
 */
export const riskSummary = ({
  diffs,
  held,
  otherPath = new Map(),
  paint,
  show,
  wrap,
}: {
  readonly diffs: ReadonlyMap<string, string>;
  readonly held: readonly Finding[];
  /** A moved file's other path, by either: its kind is the more serious. */
  readonly otherPath?: ReadonlyMap<string, string>;
  readonly paint: (codes: string, text: string) => string;
  readonly show: (text: string) => string;
  readonly wrap: (text: string, hang: number) => string;
}): string => {
  const byKind = new Map<SensitiveKind, string[]>();
  for (const { path, rule } of held) {
    const other = otherPath.get(path);
    const kind =
      rule === "sensitive-path"
        ? sensitiveKindOf(path, ...(other === undefined ? [] : [other]))
        : undefined;
    if (kind !== undefined && !(byKind.get(kind) ?? []).includes(path)) {
      byKind.set(kind, [...(byKind.get(kind) ?? []), path]);
    }
  }
  // A finding may name a moved file by its old path.
  const diffOf = (path: string): string => diffs.get(path) ?? "";
  const cache = new Map<string, DiffLine[]>();
  const linesOf = (path: string): DiffLine[] => {
    const lines = cache.get(path) ?? diffLines(diffOf(path));
    cache.set(path, lines);
    return lines;
  };
  // Held for another rule: each has its own section, with what to check.
  const others = held.filter(({ rule }) => rule !== "sensitive-path");
  const otherLines =
    others.length === 0
      ? ""
      : [
          `  ${paint("1;33", "Other held changes")}  ${others.length}`,
          ...others.map(
            ({ path, rule }) =>
              `    ${show(rule)}  ${show(path)}  (see its section below)`,
          ),
          "",
        ].join("\n");
  return [...byKind]
    .map(([kind, paths]) => {
      const { check, risk, title } = KINDS[kind];
      return [
        `  ${paint("1;33", title)}  ${paths.length} file${paths.length === 1 ? "" : "s"}`,
        `    ${paint("1;31", "Risk:")}  ${wrap(risk, 11)}`,
        `    ${paint("36", "Check:")} ${wrap(check, 11)}`,
        ...kindFacts(kind, paths, linesOf, diffOf, show).map(
          (line) => `    ${colored(line, paint)}`,
        ),
        "",
      ].join("\n");
    })
    .concat(otherLines === "" ? [] : [otherLines])
    .join("\n");
};
