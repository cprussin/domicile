// "Share this window": what an application or a page already sees moves to the
// window the user is in, on the same share.

import type { Browser } from "@domicile-desktop/sdk/desktop/browser";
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
  readonly browser: Pick<Browser, "on" | "switchSharing" | "views" | "windows">;
  readonly portals: Pick<Portals, "capturing" | "on" | "switchCast">;
};

export type SwitchShare = {
  /** Whether a share running can move to `window`. */
  canSwitchTo: (window: ShellWindow) => boolean;
  /** Moves the share to `window`. Does nothing when none is running. */
  switchTo: (window: ShellWindow) => void;
};

/** What a share shows, or can. */
type Shown = { cast: CastWindow; title: string };

enum ShareKind {
  /** The desktop casts the window, to an application. */
  Cast,
  /** A page shares a browser window. */
  Page,
}

type Share =
  | { appId: string; id: number; kind: ShareKind.Cast; shown: Shown }
  | { kind: ShareKind.Page; shown: Shown };

/** A switch the user asked for, until it shows. */
type Asked = { at: number; from: Share; to: string };

/** How long a notice stays, in milliseconds: time to see it's the wrong one. */
const NOTICE_MS = 8000;

/** How long a switch may take, in milliseconds. A later share is its own. */
const SWITCH_MS = 5000;

/**
 * Moves the latest share of one window to another: one the desktop casts, or
 * else a page's of a browser window. A share of a screen, a region or several
 * windows stays as it is. Once it has moved, `notices` says who sees what now,
 * with a "Switch back" button.
 */
export const useSwitchShare = (
  domicile: SwitchShareDesktop,
  notices: ToastManager,
): SwitchShare => {
  const { browser, portals } = domicile;
  const capturing = useSyncExternalStore(
    useCallback(
      (changed: () => void) => portals.on("change", changed),
      [portals],
    ),
    () => portals.capturing,
  );
  const pages = useSyncExternalStore(
    useCallback(
      (changed: () => void) => browser.on("change", changed),
      [browser],
    ),
    () => browser.windows,
  );
  const share = castIn(capturing) ?? pageShareIn(pages);
  const appOf = useAppNames(
    domicile,
    share?.kind === ShareKind.Cast ? [share.appId] : [],
  );
  const asked = useRef<Asked>(undefined);
  const notice = useRef<string>(undefined);

  const move = useCallback(
    (from: Share, to: CastWindow) => {
      asked.current = { at: performance.now(), from, to: idOf(to) };
      switch (from.kind) {
        case ShareKind.Cast:
          portals.switchCast(from.id, to);
          break;
        case ShareKind.Page:
          browser.switchSharing(from.shown.cast.id, to);
          break;
      }
    },
    [browser, portals],
  );

  useEffect(() => {
    const { current } = asked;
    if (current !== undefined && share !== undefined && done(current, share)) {
      asked.current = undefined;
      // The desktop casts an application's window to the browser as a whole.
      const who =
        share.kind === ShareKind.Cast && current.from.kind === ShareKind.Cast
          ? appOf(share.appId).name
          : "A web page";
      notice.current = notices.add({
        data: {
          action: {
            label: "Switch back",
            onClick: () => {
              move(share, current.from.shown.cast);
            },
          },
        } satisfies TextToastData,
        timeout: NOTICE_MS,
        title: `${who} now sees ${share.shown.title === "" ? "an untitled window" : share.shown.title}`,
      });
    }
  }, [appOf, move, notices, share]);

  // Nothing is left to switch back.
  const running = share !== undefined;
  useEffect(() => {
    if (!running && notice.current !== undefined) {
      notices.close(notice.current);
      notice.current = undefined;
    }
  }, [notices, running]);

  return {
    canSwitchTo: (window) =>
      share?.kind === ShareKind.Cast ||
      (share?.kind === ShareKind.Page &&
        // An Electron app's, which a page's share would leave out.
        !(
          window.kind === WindowKind.Browser &&
          browser.views?.some(({ parent }) => parent === browserIdOf(window.id))
        )),
    switchTo: useCallback(
      (window: ShellWindow) => {
        const from = castIn(portals.capturing) ?? pageShareIn(browser.windows);
        if (from !== undefined) {
          move(from, castOf(window));
        }
      },
      [browser, move, portals],
    ),
  };
};

/**
 * Whether `share` is the one `asked` moved, showing what it asked for. A
 * page's share of an application's window is one the desktop casts.
 */
const done = ({ at, from, to }: Asked, share: Share): boolean =>
  idOf(share.shown.cast) === to &&
  performance.now() - at < SWITCH_MS &&
  (from.kind === ShareKind.Page ||
    (share.kind === ShareKind.Cast && share.id === from.id));

/** The latest cast of one window among `capturing`. */
const castIn = (
  capturing: readonly Capturing[] | undefined,
): Share | undefined =>
  capturing
    ?.flatMap((session): readonly Share[] => {
      if (session.kind === CapturingKind.ScreenCast) {
        const [source, ...others] = session.sources;
        const shown =
          source === undefined || others.length > 0
            ? undefined
            : shownIn(source);
        return shown === undefined
          ? []
          : [
              {
                appId: session.appId,
                id: session.id,
                kind: ShareKind.Cast,
                shown,
              },
            ];
      } else {
        return [];
      }
    })
    .at(-1);

/** A page's share of a browser window that another can take the place of. */
const pageShareIn = (windows: Browser["windows"]): Share | undefined => {
  const window = windows?.findLast(
    ({ isShareSwitchable }) => isShareSwitchable,
  );
  return window === undefined
    ? undefined
    : {
        kind: ShareKind.Page,
        shown: {
          cast: {
            id: window.id,
            kind: CastSourceKind.BrowserWindow,
            title: window.title,
          },
          title: window.title,
        },
      };
};

/** The window `source` is, or `undefined` for a screen or part of one. */
const shownIn = (source: Captured): Shown | undefined => {
  switch (source.kind) {
    case CapturedKind.Window:
      return {
        cast: { id: source.id, kind: CastSourceKind.Window },
        title: source.title,
      };
    case CapturedKind.BrowserWindow:
      return {
        cast: {
          id: source.id,
          kind: CastSourceKind.BrowserWindow,
          title: source.title,
        },
        title: source.title,
      };
    case CapturedKind.Desk:
    case CapturedKind.Monitor:
    case CapturedKind.Region:
      return undefined;
  }
};

/** The window id of the window `cast` names. */
const idOf = (cast: CastWindow): string =>
  cast.kind === CastSourceKind.Window
    ? appWindowId(cast.id)
    : browserWindowId(cast.id);

const castOf = (window: ShellWindow): CastWindow =>
  window.kind === WindowKind.App
    ? { id: window.appId, kind: CastSourceKind.Window }
    : {
        id: browserIdOf(window.id) ?? window.id,
        kind: CastSourceKind.BrowserWindow,
        title: window.title,
      };
