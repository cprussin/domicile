// Gives electron-host's own lines their priorities when its stderr is a
// journal stream, as `domicile open --electron` gives each app one. The
// app's own output stays at the stream's `info`. See sd-daemon(3). Off the
// journal, its debug lines are left out.

import { fstatSync } from "node:fs";

import { readEnvironment } from "./environment.ts";

/** A syslog priority, as a journal stream's `<n>` prefix gives it. */
export const Priority = {
  Debug: 7,
  Error: 3,
  Warning: 4,
} as const;
export type Priority = (typeof Priority)[keyof typeof Priority];

/**
 * Whether the stream with this device and inode is the one `journalStream`,
 * `JOURNAL_STREAM`'s `<device>:<inode>`, names.
 */
export const isTheJournal = (
  journalStream: string | undefined,
  stat: { readonly dev: bigint; readonly ino: bigint },
) => journalStream === `${stat.dev}:${stat.ino}`;

/**
 * `text` for stderr: each line prefixed with `priority` on the journal.
 * Elsewhere, which keeps no priority to filter by, nothing for a debug line:
 * a terminal or a log file gets warnings and errors.
 */
export const journalLine = (
  priority: Priority,
  text: string,
  onJournal: boolean,
): string | undefined => {
  if (onJournal) {
    return text
      .split("\n")
      .map((line) => `<${priority}>${line}`)
      .join("\n");
  }
  return priority === Priority.Debug ? undefined : text;
};

/** Whether this process's stderr is the journal, which systemd's numbers say. */
const onJournal = isTheJournal(
  readEnvironment().JOURNAL_STREAM,
  fstatSync(2, { bigint: true }),
);

/**
 * The stream's own write, taken before the app runs: an app may replace
 * `console` and `process.stderr.write`, as Claude does, which would hide why
 * it didn't open.
 */
const write = process.stderr.write.bind(process.stderr);

/** Says one of electron-host's own lines on stderr at `priority`. */
export const say = (priority: Priority, text: string) => {
  const line = journalLine(priority, text, onJournal);
  if (line !== undefined) {
    write(`${line}\n`, goOnUnheard);
  }
};

/**
 * Goes on when nothing reads stderr anymore, as `console` does. Uncaught, the
 * write's error would be said on stderr itself, and fail again, forever.
 */
const goOnUnheard = (error: Error | null | undefined) => {
  if (error instanceof Error) {
    process.stderr.once("error", () => {
      /* Nothing is left to say it to. */
    });
  }
};
