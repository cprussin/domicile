// The vim-style command line: what a line asks for, and how it can go on.

import type { Result } from "@cprussin/option-result";
import { Err, Ok } from "@cprussin/option-result";
import { pathIn } from "@domicile-desktop/sdk-component-library/path-in";

import { parentOf } from "./place";

export enum Line {
  Cd,
  Copy,
  Cut,
  DeleteMarks,
  /** Goes to a file by its number, which is the range alone. */
  Go,
  Keys,
  MakeFolder,
  Move,
  Open,
  Paste,
  Pick,
  Quit,
  Redo,
  Rename,
  Search,
  Set,
  Sort,
  Substitute,
  Terminal,
  Trash,
  Undo,
  Unzip,
  Yank,
  Zip,
}

/** What a command takes after its name. */
export enum Takes {
  Nothing,
  /** Something, or nothing. */
  Maybe,
  Words,
  Folder,
  /** A folder or a file. */
  Path,
}

export type LineRow = {
  /** Its name, and the shorter ones. */
  names: readonly [string, ...string[]];
  line: Line;
  says: string;
  takes: Takes;
  /** What it can take, if one of a few. */
  words?: readonly string[];
};

export const SORT_WORDS = ["name", "newest", "largest", "kind"];

export const SET_WORDS = [
  "grid",
  "list",
  "hidden",
  "nohidden",
  "preview",
  "nopreview",
];

export const LINES: readonly LineRow[] = [
  {
    line: Line.Cd,
    names: ["cd"],
    says: "Go to a folder, or Home without one",
    takes: Takes.Folder,
  },
  {
    line: Line.Open,
    names: ["open", "e", "edit"],
    says: "Open a file or a folder",
    takes: Takes.Path,
  },
  {
    line: Line.MakeFolder,
    names: ["mkdir"],
    says: "Make a folder",
    takes: Takes.Words,
  },
  {
    line: Line.Rename,
    names: ["rename"],
    says: "Rename the file",
    takes: Takes.Words,
  },
  {
    line: Line.Substitute,
    names: ["s"],
    says: "Rename many: %s/old/new/",
    takes: Takes.Maybe,
  },
  {
    line: Line.Copy,
    names: ["copy", "cp", "t"],
    says: "Copy to a folder",
    takes: Takes.Folder,
  },
  {
    line: Line.Move,
    names: ["move", "mv", "m"],
    says: "Move to a folder",
    takes: Takes.Folder,
  },
  {
    line: Line.Yank,
    names: ["yank", "y"],
    says: "Copy, to paste elsewhere",
    takes: Takes.Nothing,
  },
  {
    line: Line.Cut,
    names: ["cut", "d"],
    says: "Cut, to paste elsewhere",
    takes: Takes.Nothing,
  },
  {
    line: Line.Paste,
    names: ["paste", "pu", "put"],
    says: "Paste",
    takes: Takes.Nothing,
  },
  {
    line: Line.Trash,
    names: ["trash", "rm"],
    says: "Move to the trash, or with trash! delete forever",
    takes: Takes.Nothing,
  },
  {
    line: Line.Undo,
    names: ["undo", "u"],
    says: "Undo",
    takes: Takes.Nothing,
  },
  {
    line: Line.Redo,
    names: ["redo", "red"],
    says: "Redo",
    takes: Takes.Nothing,
  },
  {
    line: Line.Pick,
    names: ["pick"],
    says: "Pick files by name, such as *.jpg",
    takes: Takes.Words,
  },
  {
    line: Line.Search,
    names: ["search", "find", "grep"],
    says: "Search everywhere",
    takes: Takes.Maybe,
  },
  {
    line: Line.Sort,
    names: ["sort"],
    says: "Sort by name, newest, largest or kind",
    takes: Takes.Words,
    words: SORT_WORDS,
  },
  {
    line: Line.Set,
    names: ["set", "se"],
    says: "Show as a grid or list, hidden files, the preview",
    takes: Takes.Words,
    words: SET_WORDS,
  },
  {
    line: Line.Zip,
    names: ["zip"],
    says: "Make a zip, with a name if you like",
    takes: Takes.Maybe,
  },
  {
    line: Line.Unzip,
    names: ["unzip"],
    says: "Unpack a zip",
    takes: Takes.Nothing,
  },
  {
    line: Line.Terminal,
    names: ["terminal", "term", "sh", "shell"],
    says: "Terminal in this folder",
    takes: Takes.Nothing,
  },
  {
    line: Line.DeleteMarks,
    names: ["delmarks", "delm"],
    says: "Forget marks, such as delmarks a",
    takes: Takes.Words,
  },
  {
    line: Line.Keys,
    names: ["help", "h"],
    says: "Every key and command",
    takes: Takes.Nothing,
  },
  {
    line: Line.Quit,
    names: ["quit", "q", "wq", "x"],
    says: "Close the window",
    takes: Takes.Nothing,
  },
];

/** Files by their places in order, both ends included. */
export type Range = { from: number; to: number };

export type ReadLine = {
  /** What follows the name. */
  given: string;
  line: Line;
  /** The files it is for, or `undefined` for those picked. */
  range: Range | undefined;
  /** Whether its name ends in `!`. */
  sure: boolean;
};

/** The files shown: how many, and which one a line starts from. */
type Files = { at: number; count: number };

const ADDRESS = String.raw`(?:\d+|[.$])?(?:[+-]\d+)?`;
const RANGE = new RegExp(`^(?:%|(${ADDRESS})(?:,(${ADDRESS}))?)`, "u");

/** What `text` asks for, or why it asks for nothing. */
export const readLine = (
  text: string,
  files: Files,
): Result<ReadLine, string> => {
  const trimmed = text.trim();
  const { after, range } = rangeIn(trimmed, files);
  const [, name = "", mark = "", given = ""] =
    /^([a-z]+)(!?)(.*)$/su.exec(after) ?? [];
  const row = rowOf(name, given);
  if (range !== undefined && after === "") {
    return Ok({ given: "", line: Line.Go, range, sure: false });
  } else if (row === undefined) {
    return Err(`There's no command called ${name === "" ? trimmed : name}`);
  } else if (row.takes === Takes.Words && given.trim() === "") {
    return Err(`${row.names[0]} needs a name after it`);
  } else {
    return Ok({
      given: given.trim(),
      line: row.line,
      range,
      sure: mark === "!",
    });
  }
};

const rowOf = (name: string, given: string): LineRow | undefined =>
  // `s/a/b/` runs into what follows it, and no other does.
  given === "" || /^\s/u.test(given) || name === "s"
    ? LINES.find(({ names }) => names.includes(name))
    : undefined;

/** The files that `text` starts with, and what follows them. */
const rangeIn = (
  text: string,
  { at, count }: Files,
): { after: string; range: Range | undefined } => {
  const [all = "", from, to] = RANGE.exec(text) ?? [];
  const after = text.slice(all.length).trimStart();
  const last = Math.max(count - 1, 0);
  if (all === "") {
    return { after, range: undefined };
  } else if (all === "%") {
    return { after, range: { from: 0, to: last } };
  } else if (from === "" || to === "") {
    // Half a range is none.
    return { after: text, range: undefined };
  } else {
    const first = placeOf(from ?? "", at, last);
    const second = to === undefined ? first : placeOf(to, at, last);
    return {
      after,
      range: { from: Math.min(first, second), to: Math.max(first, second) },
    };
  }
};

/** Where `address` is, such as `.+2`: two after the file at `at`. */
const placeOf = (address: string, at: number, last: number): number => {
  const [, base, by = "0"] = /^(\d+|[.$])?([+-]\d+)?$/u.exec(address) ?? [];
  return Math.min(Math.max(baseOf(base, at, last) + Number(by), 0), last);
};

const baseOf = (base: string | undefined, at: number, last: number): number => {
  switch (base) {
    case undefined:
    case ".": {
      return at;
    }
    case "$": {
      return last;
    }
    default: {
      return Number(base) - 1;
    }
  }
};

/** The new names that `/old/new/flags` gives, each with the place it is for. */
export const renamesOf = (
  text: string,
  names: readonly string[],
): Result<readonly (readonly [number, string])[], string> => {
  const [mark = ""] = text;
  const [, old = "", next = "", flags = "", ...others] = partsOf(text, mark);
  if (
    !/^[^\w\s]$/u.test(mark) ||
    old === "" ||
    !/^[gi]*$/u.test(flags) ||
    others.length > 0
  ) {
    return Err("Try s/old/new/");
  } else {
    return patternOf(old, flags).andThen((pattern) => {
      const renames = names.flatMap((name, index) => {
        const renamed = name.replace(
          pattern,
          (...found: (number | string | undefined)[]) => {
            // The match and its groups, before where it is.
            const at = found.findIndex((each) => typeof each === "number");
            return filled(
              next,
              found.slice(0, at).map((each) => String(each ?? "")),
            );
          },
        );
        return renamed === name ? [] : [[index, renamed] as const];
      });
      if (renames.length === 0) {
        return Err(`No name has ${old}`);
      } else if (renames.some(([, name]) => name.includes("/"))) {
        return Err("A name can't have / in it");
      } else {
        return renames.every(([, name]) => name.isWellFormed())
          ? Ok(renames)
          : Err("That would split a letter");
      }
    });
  }
};

/** `text` split at each `mark` that no backslash is before. */
const partsOf = (text: string, mark: string): readonly string[] => {
  const parts = [""];
  let escaped = false;
  for (const letter of text) {
    if (letter === mark && !escaped) {
      parts.push("");
    } else {
      const part = parts.pop() ?? "";
      parts.push(
        letter === mark ? `${part.slice(0, -1)}${letter}` : `${part}${letter}`,
      );
    }
    escaped = letter === "\\" && !escaped;
  }
  return parts;
};

/**
 * `old` as a pattern whose letters can be emoji, or where it isn't one, such as
 * for its `\-`, one whose letters are halves of them.
 */
const patternOf = (old: string, flags: string): Result<RegExp, string> =>
  compiled(old, `${flags}u`).orElse(() => compiled(old, flags));

const compiled = (old: string, flags: string): Result<RegExp, string> => {
  try {
    return Ok(new RegExp(old, flags));
  } catch {
    return Err(`${old} isn't a pattern`);
  }
};

/** `next` with `\1` as the first group `found`, and `&` as the whole match. */
const filled = (next: string, found: readonly string[]): string =>
  next.replaceAll(/\\(.)|&/gu, (_all, letter: string | undefined) => {
    if (letter === undefined) {
      return found[0] ?? "";
    } else {
      return /\d/u.test(letter) ? (found[Number(letter)] ?? "") : letter;
    }
  });

/** The places of the names that have `text`, whose capitals count if it has any. */
export const foundIn = (
  names: readonly string[],
  text: string,
): readonly number[] => {
  const folded = text === text.toLowerCase();
  return text === ""
    ? []
    : placesOf(names, (name) =>
        (folded ? name.toLowerCase() : name).includes(text),
      );
};

/** The places of the names that `glob` matches, such as `*.jpg`. */
export const globbedIn = (
  names: readonly string[],
  glob: string,
): readonly number[] => {
  const pattern = new RegExp(
    `^${glob
      .replaceAll(/[$()+.[\\\]^{|}]/gu, String.raw`\$&`)
      .replaceAll("*", ".*")
      .replaceAll("?", ".")}$`,
    "isu",
  );
  return placesOf(names, (name) => pattern.test(name));
};

const placesOf = (
  names: readonly string[],
  has: (name: string) => boolean,
): readonly number[] =>
  names.flatMap((name, index) => (has(name) ? [index] : []));

/** What a relative path is from. */
export type From = { folder: string; home: string };

/** The path that `text` names. */
export const pathOf = (text: string, { folder, home }: From): string =>
  absolute(text, { folder, home })
    .split("/")
    .reduce((path, name) => {
      if (name === "" || name === ".") {
        return path;
      } else {
        return name === ".." ? (parentOf(path) ?? "/") : pathIn(path, name);
      }
    }, "/");

const absolute = (text: string, { folder, home }: From): string => {
  if (text.startsWith("/")) {
    return text;
  } else {
    return /^~(?:\/|$)/u.test(text)
      ? `${home}${text.slice(1)}`
      : `${folder}/${text}`;
  }
};

type Completing = {
  at: From;
  /** What a folder holds: nothing when it can't be read. */
  list: (
    folder: string,
  ) => Promise<readonly { folder: boolean; name: string }[]>;
};

/** The lines that `text` could go on to be, each a word longer. */
export const completionsOf = async (
  text: string,
  { at, list }: Completing,
): Promise<readonly string[]> => {
  const [, before = "", name = "", space = "", given = ""] =
    /^([^a-z]*)([a-z]*)(\s*)(.*)$/su.exec(text) ?? [];
  const row = LINES.find(({ names }) => names.includes(name));
  if (space === "") {
    return LINES.flatMap(({ names: [first] }) =>
      name !== "" && first.startsWith(name) ? [`${before}${first}`] : [],
    );
  } else {
    const start = `${before}${name}${space}`;
    return (await givenOf(row, given, { at, list })).map(
      (each) => `${start}${each}`,
    );
  }
};

/** What a command could be given that starts as `given`. */
const givenOf = async (
  row: LineRow | undefined,
  given: string,
  { at, list }: Completing,
): Promise<readonly string[]> => {
  if (row?.takes === Takes.Folder || row?.takes === Takes.Path) {
    const cut = given.lastIndexOf("/") + 1;
    const [folder, name] = [given.slice(0, cut), given.slice(cut)];
    return (await list(pathOf(folder, at)))
      .filter(
        (each) =>
          (each.folder || row.takes === Takes.Path) &&
          each.name.toLowerCase().startsWith(name.toLowerCase()) &&
          (name.startsWith(".") || !each.name.startsWith(".")),
      )
      .map((each) => `${folder}${each.name}${each.folder ? "/" : ""}`)
      .toSorted((one, other) => one.localeCompare(other));
  } else {
    return (row?.words ?? []).filter((word) => word.startsWith(given));
  }
};
