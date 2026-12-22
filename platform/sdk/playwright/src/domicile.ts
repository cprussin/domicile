import { spawn } from "node:child_process";
import { eachLine } from "./lines.ts";
import { DEFAULT_TIMEOUT } from "./poll.ts";

/** The `domicile` command, whose desktop a script drives. */
export type Domicile = {
  /**
   * Runs it to its end, and returns what it printed. Stops it after `timeout`
   * milliseconds, 30 seconds when left out: an app that hangs would hold it.
   */
  readonly run: (args: readonly string[], timeout?: number) => Promise<string>;
  /** Starts it, to talk to while it runs. */
  readonly start: (args: readonly string[]) => Talking;
};

/** A `domicile` command that reads and prints lines until either side ends. */
export type Talking = {
  readonly say: (line: string) => void;
  readonly end: () => void;
  readonly onLine: (heard: (line: string) => void) => void;
  /** Called once it has ended, with what it said went wrong, if it did. */
  readonly onEnd: (ended: (why: string | undefined) => void) => void;
};

export const domicile: Domicile = {
  run: (args, timeout = DEFAULT_TIMEOUT) =>
    new Promise((resolve, reject) => {
      const { child, onEnd } = started(args, timeout);
      child.stdin.end();
      const printed: string[] = [];
      child.stdout.on("data", (text: string) => {
        printed.push(text);
      });
      onEnd((why) => {
        if (why === undefined) {
          resolve(printed.join(""));
        } else {
          reject(new Error(`domicile ${args[0]} failed: ${why}`));
        }
      });
    }),
  start: (args) => {
    const { child, onEnd } = started(args);
    return {
      end: () => {
        child.stdin.end();
      },
      onEnd,
      onLine: (heard) => {
        eachLine(child.stdout, heard);
      },
      say: (line) => {
        child.stdin.write(`${line}\n`);
      },
    };
  },
};

const started = (args: readonly string[], timeout?: number) => {
  const child = spawn("domicile", [...args], {
    // biome-ignore lint/style/noProcessEnv: the session's own, which says where its desktop is
    env: process.env,
    timeout,
  });
  child.stdout.setEncoding("utf8");
  const complaints: string[] = [];
  child.stderr.setEncoding("utf8").on("data", (text: string) => {
    complaints.push(text);
  });
  // A write to a command that has ended. `close` says why it did.
  child.stdin.on("error", () => undefined);
  return {
    child,
    onEnd: (ended: (why: string | undefined) => void) => {
      child.once("error", (error) => {
        ended(unstarted(error));
      });
      child.once("close", (code) => {
        if (code === 0) {
          ended(undefined);
        } else if (child.killed) {
          ended(`it took over ${timeout} ms`);
        } else {
          ended(complaint(complaints.join("")));
        }
      });
    },
  };
};

const unstarted = (error: Error): string =>
  "code" in error && error.code === "ENOENT"
    ? "there is no `domicile` on PATH, so run this from the desktop it drives"
    : error.message;

/** What `domicile` complained of, without the "error:" it opens with. */
const complaint = (said: string): string =>
  said.trim().replace(/^error: /u, "");
