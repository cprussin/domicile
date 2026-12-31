// "Share this window": what an application already sees moves to the window
// the user is in, on the same share.

import type { Portals } from "@domicile-desktop/sdk/desktop/portals";
import type {
  Captured,
  Capturing,
  CastWindow,
} from "@domicile-desktop/sdk/portal";
import {
  CapturedKind,
  CapturingKind,
  CastSourceKind,
} from "@domicile-desktop/sdk/portal";
import type {
  TextToastData,
  ToastManager,
} from "@domicile-desktop/sdk-component-library/Toaster";
import type { NamingDesktop } from "@domicile-desktop/sdk-component-library/useAppNames";
import { useAppNames } from "@domicile-desktop/sdk-component-library/useAppNames";
import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";

import type { ShellWindow } from "./window";
import {
  appWindowId,
  browserIdOf,
  browserWindowId,
  WindowKind,
} from "./window";

/** What the switch reads and does. */
export type SwitchShareDesktop = NamingDesktop & {
  readonly portals: Pick<Portals, "capturing" | "on" | "switchCast">;
};

export type SwitchShare = {
  /** Whether an application's share can move to another window. */
  offered: boolean;
  /** Moves the share to `window`. Does nothing when none is running. */
  switchTo: (window: ShellWindow) => void;
};

/** A share of one window, and the window. */
type Share = { appId: string; id: number; window: SharedWindow };

type SharedWindow = Extract<
  Captured,
  { kind: CapturedKind.BrowserWindow | CapturedKind.Window }
>;

/** How long a notice stays, in milliseconds: time to see it's the wrong one. */
const NOTICE_MS = 8000;

/**
 * Moves the latest share of one window to another. A share of a screen, a
 * region or several windows stays as it is. Once it has moved, `notices` says
 * who sees what now, with a "Switch back" button.
 */
export const useSwitchShare = (
  domicile: SwitchShareDesktop,
  notices: ToastManager,
): SwitchShare => {
  const { portals } = domicile;
  const capturing = useSyncExternalStore(
    useCallback(
      (changed: () => void) => portals.on("change", changed),
      [portals],
    ),
    () => portals.capturing,
  );
  const share = shareOf(capturing);
  const appOf = useAppNames(domicile, share === undefined ? [] : [share.appId]);
  // What the user asked a share to show, until it does.
  const asked = useRef<{ from: SharedWindow; to: string; share: number }>(
    undefined,
  );
  const notice = useRef<{ id: string; share: number }>(undefined);

  const move = useCallback(
    (from: Share, to: CastWindow) => {
      asked.current = { from: from.window, share: from.id, to: idOf(to) };
      portals.switchCast(from.id, to);
    },
    [portals],
  );

  useEffect(() => {
    const { current } = asked;
    if (
      current !== undefined &&
      share?.id === current.share &&
      idOf(castOf(share.window)) === current.to
    ) {
      asked.current = undefined;
      const id = notices.add({
        data: {
          action: {
            label: "Switch back",
            onClick: () => {
              move(share, castOf(current.from));
            },
          },
        } satisfies TextToastData,
        timeout: NOTICE_MS,
        title: `${appOf(share.appId).name} now sees ${titleOf(share.window)}`,
      });
      notice.current = { id, share: share.id };
    }
  }, [appOf, move, notices, share]);

  // Nothing is left to switch back.
  const running = share?.id;
  useEffect(() => {
    if (notice.current !== undefined && notice.current.share !== running) {
      notices.close(notice.current.id);
      notice.current = undefined;
    }
  }, [notices, running]);

  const switchTo = useCallback(
    (window: ShellWindow) => {
      const running = shareOf(portals.capturing);
      if (running !== undefined) {
        move(running, castOfShell(window));
      }
    },
    [move, portals],
  );

  return { offered: share !== undefined, switchTo };
};

/** The latest share of one window among `capturing`. */
const shareOf = (
  capturing: readonly Capturing[] | undefined,
): Share | undefined =>
  capturing
    ?.flatMap((session) => {
      if (session.kind === CapturingKind.ScreenCast) {
        const [source, ...others] = session.sources;
        return source !== undefined && others.length === 0 && isWindow(source)
          ? [{ appId: session.appId, id: session.id, window: source }]
          : [];
      } else {
        return [];
      }
    })
    .at(-1);

const isWindow = (source: Captured): source is SharedWindow =>
  source.kind === CapturedKind.Window ||
  source.kind === CapturedKind.BrowserWindow;

/** The window id of the window `cast` names. */
const idOf = (cast: CastWindow): string =>
  cast.kind === CastSourceKind.Window
    ? appWindowId(cast.id)
    : browserWindowId(cast.id);

const castOf = (window: SharedWindow): CastWindow =>
  window.kind === CapturedKind.Window
    ? { id: window.id, kind: CastSourceKind.Window }
    : {
        id: window.id,
        kind: CastSourceKind.BrowserWindow,
        title: window.title,
      };

const castOfShell = (window: ShellWindow): CastWindow =>
  window.kind === WindowKind.App
    ? { id: window.appId, kind: CastSourceKind.Window }
    : {
        id: browserIdOf(window.id) ?? window.id,
        kind: CastSourceKind.BrowserWindow,
        title: window.title,
      };

const titleOf = ({ title }: SharedWindow): string =>
  title === "" ? "an untitled window" : title;
