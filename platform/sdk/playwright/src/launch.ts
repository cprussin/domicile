import type { AppWindow } from "./app-window.ts";
import { appWindow } from "./app-window.ts";
import type { Waiting } from "./elements.ts";
import { DEFAULT_TIMEOUT, poll } from "./poll.ts";
import type { Seat } from "./seat.ts";
import { nativeWindows } from "./windows.ts";

/**
 * Starts `command`, and waits for its window: the new one with `seat`'s
 * keyboard in it, which is why nothing else moves that meanwhile.
 */
export const launchApp = (
  seat: Seat,
  command: readonly [string, ...string[]],
  { timeout = DEFAULT_TIMEOUT }: Waiting = {},
): Promise<AppWindow> =>
  seat.turn(async () => {
    const { domicile, session } = seat;
    const before = new Set(
      (await nativeWindows(domicile)).map((window) => window.id),
    );
    await domicile.run(["exec", "--agent", String(session), ...command]);
    const opened = await poll(
      async (left) =>
        (await nativeWindows(domicile, left)).find(
          (window) =>
            window.held_by === `agent-${session}` && !before.has(window.id),
        ),
      () => `${command[0]} opened no window`,
      timeout,
    );
    return appWindow(seat, opened.id);
  });
