import type { Domicile } from "./domicile.ts";

/** A `domicile` that answers from a test, and keeps what it was asked. */
export class FakeDomicile implements Domicile {
  /** Each command run, joined by spaces. */
  readonly ran: string[] = [];
  /** Each line said to the last command started. */
  readonly said: unknown[] = [];
  /** What `list-windows --json` prints. */
  windows: readonly object[] = [];
  /** What `accessibility --json` prints as its elements. */
  elements: readonly object[] = [];
  /** Whether it says there were more. */
  cut = false;
  /** Why it says it could not read some elements' children. */
  unlisted: readonly { readonly why: string }[] = [];
  /** Run before a command answers, which it fails when this throws. */
  onRun: (command: string) => void = () => undefined;

  /** Has the command started print `message`. */
  print = (message: object): void => {
    this.#heard(JSON.stringify(message));
  };

  /** Ends the command started, with what it said went wrong. */
  end = (why?: string): void => {
    this.#ended(why);
  };

  run = (args: readonly string[]): Promise<string> => {
    const command = args.join(" ");
    this.ran.push(command);
    return new Promise((resolve) => {
      this.onRun(command);
      resolve(this.#printed(args[0]));
    });
  };

  start = (args: readonly string[]) => {
    this.ran.push(args.join(" "));
    return {
      end: () => {
        this.#ended(undefined);
      },
      onEnd: (ended: (why: string | undefined) => void) => {
        this.#ended = ended;
      },
      onLine: (heard: (line: string) => void) => {
        this.#heard = heard;
      },
      say: (line: string) => {
        this.said.push(JSON.parse(line));
      },
    };
  };

  #heard: (line: string) => void = () => undefined;
  #ended: (why: string | undefined) => void = () => undefined;

  readonly #printed = (command: string | undefined): string => {
    switch (command) {
      case "accessibility": {
        return JSON.stringify({
          cut: this.cut,
          elements: this.elements,
          unlisted: this.unlisted,
        });
      }
      case "list-windows": {
        return JSON.stringify(this.windows);
      }
      default: {
        return "";
      }
    }
  };
}
