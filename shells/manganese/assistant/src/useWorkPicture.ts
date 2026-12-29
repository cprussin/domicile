import type { Result } from "@cprussin/option-result";
import { logger } from "@domicile-desktop/sdk/logger";
import { PreviewedWindow } from "@domicile-desktop/sdk/previewed-window";
import type { SystemError } from "@domicile-desktop/sdk/system";
import { useEffect, useState } from "react";
import type { DeskWindow } from "./desk-window";
import { DeskWindowKind } from "./desk-window";

const log = logger("assistant");

/** How long a picture stays up before the next is drawn. */
const REDRAW_MS = 1000;

/** Draws a window as it last drew itself, as `Capture.preview` does. */
export type DrawWindow = (
  window: PreviewedWindow,
) => Promise<Result<string, SystemError>>;

/**
 * `window` as `draw` draws it, again every second: its frame's `data:` URL, or
 * `undefined` until there is one.
 */
export const useWorkPicture = (
  window: DeskWindow | undefined,
  draw: DrawWindow,
): string | undefined => {
  const [drawn, setDrawn] = useState<{ id: string; frame: string } | undefined>(
    undefined,
  );
  // Primitives, so a window rebuilt on each render goes on being drawn.
  const id = window?.id;
  const kind = window?.kind;

  useEffect(() => {
    const at: {
      next: ReturnType<typeof setTimeout> | undefined;
      over: boolean;
    } = { next: undefined, over: false };
    const redraw = (id: string, kind: DeskWindowKind) => {
      draw(previewed(id, kind))
        .then((frame) => {
          if (!at.over) {
            // A window that can't be drawn just now keeps its last picture.
            frame.match({
              Err: () => undefined,
              Ok: (frame) => {
                setDrawn({ frame, id });
              },
            });
            at.next = setTimeout(() => {
              redraw(id, kind);
            }, REDRAW_MS);
          }
        })
        .catch((error: unknown) => {
          log.error("the window it works in was not drawn", error);
        });
    };
    if (id !== undefined && kind !== undefined) {
      redraw(id, kind);
    }
    return () => {
      at.over = true;
      clearTimeout(at.next);
    };
  }, [draw, id, kind]);

  return drawn?.id === id ? drawn?.frame : undefined;
};

const previewed = (id: string, kind: DeskWindowKind): PreviewedWindow => {
  switch (kind) {
    case DeskWindowKind.App: {
      return PreviewedWindow.App(id);
    }
    case DeskWindowKind.Browser: {
      return PreviewedWindow.Browser(id);
    }
  }
};
