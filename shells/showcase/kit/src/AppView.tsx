/// <reference types="@domicile-desktop/sdk-react/elements" />

// An application's window and its popups, filling the box it is in.

import type { Box, ClientWindow } from "@domicile-desktop/sdk/desktop/windows";
import { logger } from "@domicile-desktop/sdk/logger";
import type { WindowState } from "@domicile-desktop/sdk/window-state";
import { useDomicile } from "@domicile-desktop/sdk-react/domicile-provider";
import { usePointerConfinement } from "@domicile-desktop/sdk-react/pointer-confinement";
import { useWindows } from "@domicile-desktop/sdk-react/windows";
import type { CSSProperties } from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import type { AppWindow } from "./open-window";

const log = logger("showcase");

type Props = {
  window: AppWindow;
  /** Changes whenever the shell moves or resizes the window. */
  place: string;
  /** Whether the window is anywhere the user can see. */
  seen: boolean;
  /** Whether the user is dragging its edge. */
  resizing: boolean;
  states: readonly WindowState[];
};

/**
 * The window fills the nearest positioned ancestor, and its popups are placed
 * from the ancestor's corner, so one can reach past the window. Each is in a
 * `[data-surface]` for the shell to style, and a popup's is `[data-popup]`.
 */
export const AppView = ({ place, resizing, seen, states, window }: Props) => {
  const domicile = useDomicile();
  const { ref: appId } = window;
  const element = useRef<HTMLAppElement>(null);
  const [box, setBox] = useState<Box | undefined>(undefined);

  // `place` stands for where the shell put the element, which is what the box
  // is read from.
  useLayoutEffect(() => {
    const drawn = seen && place !== "" ? element.current : null;
    const { height, width, x, y } =
      drawn === null ? NOWHERE : drawn.getBoundingClientRect();
    const now = { height, width, x, y };
    domicile.windows.setBounds(appId, now);
    setBox(drawn === null ? undefined : now);
  }, [appId, domicile, place, seen]);

  useWindowStates(appId, states);
  usePointerConfinement(domicile, appId, box, seen);

  const popups = usePopups(appId);
  return (
    <>
      <div data-surface="" style={SURFACE}>
        <app
          app-id={appId}
          ref={element}
          resizing={resizing ? "" : undefined}
          style={{
            ...FILL,
            cursor: window.client.cursorImage ?? window.client.cursor,
          }}
        />
      </div>
      {popups.map(({ popup, x, y }) => (
        <div
          data-popup=""
          data-surface=""
          key={popup.appId}
          style={{
            height: popup.height,
            left: x,
            position: "absolute",
            top: y,
            width: popup.width,
          }}
        >
          <app
            app-id={popup.appId}
            style={{ ...FILL, cursor: popup.cursorImage ?? popup.cursor }}
          />
        </div>
      ))}
    </>
  );
};

const NOWHERE: Box = { height: 0, width: 0, x: 0, y: 0 };

const SURFACE: CSSProperties = { inset: 0, position: "absolute" };

const FILL: CSSProperties = { display: "block", height: "100%", width: "100%" };

const useWindowStates = (
  appId: string,
  states: readonly WindowState[],
): void => {
  const { windows } = useDomicile();
  // The array is new on every render; its contents are what change.
  const key = states.join(" ");
  useEffect(() => {
    windows
      .setStates(appId, key === "" ? [] : key.split(" ").map(Number))
      .then((result) => {
        result.match({
          Err: (error) => {
            log.warn(`${appId} was not told how it is laid out`, error);
          },
          Ok: () => undefined,
        });
      })
      .catch((error: unknown) => {
        log.error(`${appId} was not told how it is laid out`, error);
      });
  }, [appId, key, windows]);
};

type Placed = { popup: ClientWindow; x: number; y: number };

const usePopups = (appId: string): readonly Placed[] =>
  popupsOf(useWindows(), appId, 0, 0);

/** The popups over `parent`, and theirs, from the window's corner. */
const popupsOf = (
  windows: readonly ClientWindow[],
  parent: string,
  left: number,
  top: number,
): readonly Placed[] =>
  windows
    .filter((client) => client.parent === parent)
    .flatMap((popup) => {
      const x = left + (popup.x ?? 0);
      const y = top + (popup.y ?? 0);
      return [{ popup, x, y }, ...popupsOf(windows, popup.appId, x, y)];
    });
