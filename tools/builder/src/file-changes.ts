// Compares the files that two installs of a shell hold.

import { lstatSync, readdirSync, readFileSync, readlinkSync } from "node:fs";
import path from "node:path";

import { lineDiff } from "./line-diff";
import { printable } from "./printable";

/** A line longer than this is one no person reads, such as minified code. */
const LONGEST = 2000;

export type Count = {
  /** Lines added. */
  readonly added: number;
  /** Files changed. */
  readonly changed: number;
  /** Lines removed. */
  readonly removed: number;
};

export type FileChanges = {
  readonly packages: Count;
  readonly shell: Count;
  /** The changes, as a unified diff. */
  readonly text: string;
  /** Changed files that a person can't read, which `text` leaves out. */
  readonly unreadable: readonly string[];
};

/** What differs between the projects that hold two versions of `shell`. */
export const fileChanges = (
  shell: string,
  before: string,
  after: string,
): FileChanges => {
  const [old, now] = [before, after].map((project) =>
    path.join(project, "node_modules"),
  ) as [string, string];
  const changed = [...new Set([...filesIn(old), ...filesIn(now)])]
    .sort()
    .flatMap((name) => {
      const [was, is] = [old, now].map((root) =>
        contentOf(path.join(root, name)),
      ) as [string, string];
      return was === is ? [] : [fileChange(name, was, is)];
    });
  const own = changed.filter(({ name }) => isOwn(shell, name));
  return {
    packages: total(changed.filter((change) => !own.includes(change))),
    shell: total(own),
    text: changed.map(({ text }) => text).join(""),
    unreadable: changed
      .filter(({ readable }) => !readable)
      .map(({ name }) => printable(name)),
  };
};

type FileChange = {
  readonly added: number;
  readonly name: string;
  readonly readable: boolean;
  readonly removed: number;
  readonly text: string;
};

const fileChange = (name: string, was: string, is: string): FileChange => {
  const { added, lines, removed } = lineDiff(was, is);
  const readable = [was, is].every(isReadable);
  const shown = printable(name);
  return {
    added,
    name,
    readable,
    removed,
    text: readable
      ? `--- ${shown}\n+++ ${shown}\n${lines.map((line) => `${printable(line)}\n`).join("")}`
      : `--- ${shown}\n+++ ${shown}\nMinified or not text, so its changes can't be read.\n`,
  };
};

const isReadable = (text: string): boolean =>
  !text.includes("\0") &&
  text.split("\n").every((line) => line.length <= LONGEST);

/** Whether the file `name` is the shell's own, not a package's inside it. */
const isOwn = (shell: string, name: string): boolean =>
  name.startsWith(`${shell}/`) &&
  !name.slice(shell.length).includes("/node_modules/");

const total = (changes: readonly FileChange[]): Count => ({
  added: changes.reduce((sum, { added }) => sum + added, 0),
  changed: changes.length,
  removed: changes.reduce((sum, { removed }) => sum + removed, 0),
});

/**
 * Every file and link under `root`, by its path there. Leaves out what is
 * hidden at the top: package managers' and build tools' own files.
 */
const filesIn = (root: string): readonly string[] =>
  readdirSync(root)
    .filter((name) => !name.startsWith("."))
    .flatMap((name) => filesAt(root, name));

const filesAt = (root: string, name: string): readonly string[] =>
  lstatSync(path.join(root, name)).isDirectory()
    ? readdirSync(path.join(root, name)).flatMap((inside) =>
        filesAt(root, `${name}/${inside}`),
      )
    : [name];

/** A file's text, where a link leads, or nothing if there is no file. */
const contentOf = (file: string): string => {
  const found = lstatSync(file, { throwIfNoEntry: false });
  if (found?.isSymbolicLink() === true) {
    return `link to ${readlinkSync(file)}\n`;
  } else {
    return found?.isFile() === true ? readFileSync(file, "utf8") : "";
  }
};
