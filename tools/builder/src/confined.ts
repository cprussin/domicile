// Runs a step of a build in a box that `domicile-confine` makes.

import type { Reach } from "./reach";
import { confineArguments } from "./reach";
import { SaidKind, said, shown } from "./said";

/** A program to run, and the box to run it in. */
export type Confined = {
  /** The program and its arguments. */
  readonly command: readonly string[];
  /** `domicile-confine`. */
  readonly confine: string;
  readonly cwd: string;
  readonly reach: Reach;
};

/** What a caller does with what a confined step says while it runs. */
export type Listener = {
  /** A line of its stderr. */
  readonly error: (line: string) => void;
  /** A line of its stdout that `domicile` reads as the build log. */
  readonly log: (line: string) => void;
  /** Any line of its stdout, as it is. */
  readonly printed?: (line: string) => void;
  readonly serving?: () => void;
};

/** A confined step that is running. */
export type Running = {
  /** Resolves once it ends well. Rejects with why it didn't. */
  readonly done: Promise<void>;
  /** Asks it to stop. */
  readonly stop: () => void;
};

/**
 * Start `command` in its box. Its output is piped, so it never holds the
 * user's terminal, and reaches `listener` line by line.
 */
export const confined = (
  { command, confine, cwd, reach }: Confined,
  listener: Listener,
): Running => {
  const child = Bun.spawn([confine, ...confineArguments(reach), ...command], {
    cwd,
    env: reach.environment,
    stderr: "pipe",
    stdin: "ignore",
    stdout: "pipe",
  });
  return {
    done: finished(child, listener),
    stop: () => {
      child.kill("SIGTERM");
    },
  };
};

type Child = Bun.Subprocess<"ignore", "pipe", "pipe">;

const finished = async (child: Child, listener: Listener): Promise<void> => {
  const errors: string[] = [];
  const failures: string[] = [];
  const [code] = await Promise.all([
    child.exited,
    eachLine(child.stdout, (line) => {
      listener.printed?.(line);
      const heard = said(line);
      switch (heard.kind) {
        case SaidKind.Failed: {
          failures.push(heard.why);
          break;
        }
        case SaidKind.Log: {
          listener.log(heard.line);
          break;
        }
        case SaidKind.Serving: {
          listener.serving?.();
          break;
        }
      }
    }),
    eachLine(child.stderr, (raw) => {
      const line = shown(raw);
      errors.push(line);
      listener.error(line);
    }),
  ]);
  if (code !== 0) {
    const why = (failures.length > 0 ? failures : errors).join("\n");
    throw new Error(withReach(why === "" ? `it exited with ${code}` : why));
  }
};

/** Calls `heard` with each line of `output` as it comes. */
const eachLine = async (
  output: ReadableStream<Uint8Array>,
  heard: (line: string) => void,
): Promise<void> => {
  const decoder = new TextDecoder();
  let rest = "";
  for await (const chunk of output) {
    const lines = `${rest}${decoder.decode(chunk, { stream: true })}`.split(
      "\n",
    );
    rest = lines.pop() ?? "";
    lines.forEach(heard);
  }
  if (rest !== "") {
    heard(rest);
  }
};

/** What the system says of a file or socket out of the box's reach. */
const OUT_OF_REACH =
  /EACCES|EPERM|AccessDenied|[Pp]ermission denied|not permitted/;

/** `why`, and what a shell's build may reach if that may be the reason. */
const withReach = (why: string): string =>
  OUT_OF_REACH.test(why)
    ? `${why}\n\nA shell is built without access to your other files, your environment or the network. It can read its own project and the files it imports, and no program it starts can reach more. See https://domicile-desktop.com/docs/shells/packaging#what-a-build-can-reach`
    : why;
