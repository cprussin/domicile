import { apart, throwApart } from "./apart.ts";
import type { DesktopStatus } from "./electron/power.ts";
import type { ListedDisplay } from "./electron/screen.ts";
import { createLineFramer } from "./line-framer.ts";

/** Who hears the desktop's displays, and who its status. */
export type DesktopListeners = {
  readonly displays: readonly ((listed: readonly ListedDisplay[]) => void)[];
  readonly statuses: readonly ((status: DesktopStatus) => void)[];
};

/**
 * Hands `listeners` each update in `output`, what `domicile subscribe displays
 * status` prints, until it ends. A listener that throws stops no other.
 */
export const hearDesktopUpdates = async (
  output: AsyncIterable<Uint8Array>,
  { displays, statuses }: DesktopListeners,
  rethrow: typeof throwApart = throwApart,
) => {
  const decoder = new TextDecoder();
  const frame = createLineFramer();
  for await (const chunk of output) {
    const lines = frame(decoder.decode(chunk, { stream: true }));
    for (const line of lines.filter((l) => l.trim() !== "")) {
      const message = JSON.parse(line) as {
        type: string;
        displays?: ListedDisplay[];
        status?: DesktopStatus;
      } & DesktopStatus;
      if (message.type === "display_list" && message.displays !== undefined) {
        const listed = message.displays;
        for (const hear of displays) {
          apart(() => hear(listed), rethrow);
        }
      } else if (message.type === "status") {
        for (const hear of statuses) {
          apart(() => hear(message.status ?? message), rethrow);
        }
      }
    }
  }
};
