// What applications ask of their windows, which the compositor leaves to the
// shell.

import type { Result } from "@cprussin/option-result";
import { logger } from "@domicile-desktop/sdk/logger";
import { eachOf } from "@domicile-desktop/sdk/streams";
import type { Listening, SystemError } from "@domicile-desktop/sdk/system";
import type {
  Bell,
  ResizeEdge,
  WindowRequest,
} from "@domicile-desktop/sdk/window-state";
import { WindowRequestKind } from "@domicile-desktop/sdk/window-state";
import { useDomicile } from "@domicile-desktop/sdk-react/domicile-provider";
import { useEffect, useEffectEvent, useRef } from "react";

import type { Press } from "./drag";
import { pressOf } from "./drag";
import { appWindowId } from "./open-window";

const log = logger("showcase");

type Handlers = {
  onMaximize: (id: string, maximized: boolean) => void;
  onFullscreen: (id: string, fullscreen: boolean) => void;
  onMinimize: (id: string) => void;
  /** Its own title bar was pressed, or with `edge`, its own border. */
  onDrag: (id: string, press: Press, edge: ResizeEdge | undefined) => void;
};

export const useWindowRequests = (handlers: Handlers): void => {
  const { windows } = useDomicile();
  const press = useHeldPress();
  const asked = useEffectEvent((request: WindowRequest) => {
    const id = appWindowId(request.appId);
    switch (request.kind) {
      case WindowRequestKind.Maximize:
      case WindowRequestKind.Unmaximize: {
        handlers.onMaximize(id, request.kind === WindowRequestKind.Maximize);
        break;
      }
      case WindowRequestKind.Fullscreen:
      case WindowRequestKind.Unfullscreen: {
        handlers.onFullscreen(
          id,
          request.kind === WindowRequestKind.Fullscreen,
        );
        break;
      }
      case WindowRequestKind.Minimize: {
        handlers.onMinimize(id);
        break;
      }
      case WindowRequestKind.Move:
      case WindowRequestKind.Resize: {
        // One that comes after the release has nothing to drag.
        if (press.current !== undefined) {
          handlers.onDrag(
            id,
            press.current,
            request.kind === WindowRequestKind.Resize
              ? request.edges
              : undefined,
          );
        }
        break;
      }
    }
  });
  useEffect(
    () =>
      listen("window requests", windows.requests(), (request) => {
        asked(request);
      }),
    [windows],
  );
};

/** Hears each window that rings its bell, such as a terminal's `\a`. */
export const useBells = (onBell: (id: string) => void): void => {
  const { windows } = useDomicile();
  const rang = useEffectEvent(({ appId }: Bell) => {
    if (appId !== undefined) {
      onBell(appWindowId(appId));
    }
  });
  useEffect(
    () =>
      listen("bells", windows.bells(), (bell) => {
        rang(bell);
      }),
    [windows],
  );
};

/** The press held now, if any, whatever it landed on. */
const useHeldPress = () => {
  const held = useRef<Press | undefined>(undefined);
  useEffect(() => {
    const down = (event: PointerEvent) => {
      held.current = pressOf(event);
    };
    const up = () => {
      held.current = undefined;
    };
    // Captured, so a handler that stops the event does not hide it.
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("pointerup", up, true);
    return () => {
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("pointerup", up, true);
    };
  }, []);
  return held;
};

/** Calls `each` with what `asked` hears, until the returned stop. */
const listen = <T>(
  what: string,
  asked: Promise<Result<Listening<T>, SystemError>>,
  each: (item: T) => void,
): (() => void) => {
  const state: { stopped: boolean; stop: () => void } = {
    stop: () => undefined,
    stopped: false,
  };
  const failed = (error: unknown) => {
    log.error(`cannot hear ${what}`, error);
  };
  asked
    .then((result) => {
      result.match({
        Err: failed,
        Ok: (listening) => {
          state.stop = () => {
            listening.stop();
          };
          if (state.stopped) {
            listening.stop();
          } else {
            eachOf(listening.items, each).catch(failed);
          }
        },
      });
    })
    .catch(failed);
  return () => {
    state.stopped = true;
    state.stop();
  };
};
