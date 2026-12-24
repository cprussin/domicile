import type { ByRole, ElementLocator, Waiting } from "./elements.ts";
import { elementsByRole } from "./elements.ts";
import { DEFAULT_TIMEOUT, poll } from "./poll.ts";
import type { Seat } from "./seat.ts";
import { nativeWindows } from "./windows.ts";

/** A native app's window: a terminal, an editor, anything but the browser. */
export type AppWindow = {
  /** Its id, as `domicile list-windows` prints it. */
  readonly id: string;
  /** Its title now. Rejects once it has closed. */
  readonly title: () => Promise<string>;
  /**
   * Its elements by role, an ARIA one such as `button` or AT-SPI's own, read
   * from the app's accessibility tree.
   */
  readonly getByRole: (role: string, by?: ByRole) => ElementLocator;
  /**
   * Presses a chord in it on the script's own keyboard, such as
   * `ctrl+shift+s`, as `domicile key` takes it.
   */
  readonly press: (chord: string) => Promise<void>;
  /** Types text in it on the script's own keyboard. */
  readonly type: (text: string) => Promise<void>;
  /** Asks it to close, and waits until it has. The app may ask first. */
  readonly close: (options?: Waiting) => Promise<void>;
};

/** Window `id`, whose input comes from `seat`. */
export const appWindow = (seat: Seat, id: string): AppWindow => {
  const { domicile, session, turn } = seat;
  const agent = ["--agent", String(session)];

  const input = (command: "key" | "type", keys: string) =>
    turn(async () => {
      await domicile.run(["focus-window", ...agent, id]);
      await domicile.run([command, ...agent, "--window", id, keys]);
    });

  const listed = async (timeout?: number) =>
    (await nativeWindows(domicile, timeout)).find((window) => window.id === id);

  return {
    close: async ({ timeout = DEFAULT_TIMEOUT } = {}) => {
      await domicile.run(["close-window", "--window", id]);
      await poll(
        async (left) => ((await listed(left)) === undefined ? true : undefined),
        () => "the window did not close",
        timeout,
      );
    },
    getByRole: (role, by) => elementsByRole(domicile, id, role, by),
    id,
    press: (chord) => input("key", chord),
    title: async () => {
      const window = await listed();
      if (window === undefined) {
        throw new Error("the window has closed");
      } else {
        return window.title;
      }
    },
    type: (text) => input("type", text),
  };
};
