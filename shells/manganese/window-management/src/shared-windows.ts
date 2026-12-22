// The windows someone outside the desktop sees, such as on a call.

import type { Domicile } from "@domicile-desktop/sdk/desktop/desktop";
import type { Captured, Capturing } from "@domicile-desktop/sdk/portal";
import { CapturedKind, CapturingKind } from "@domicile-desktop/sdk/portal";
import { useCallback, useMemo, useSyncExternalStore } from "react";

import { appWindowId, browserIdOf, browserWindowId } from "./window";
import type { WindowState } from "./window-state";
import { windowsOn } from "./workspace";

/**
 * The window ids of the windows shared one by one: each an application
 * records through the ScreenCast portal, and each browser window a page
 * shares. A shared screen or region lists none.
 */
export const useSharedWindows = (
  domicile: Pick<Domicile, "browser" | "portals">,
): ReadonlySet<string> => {
  const subscribe = useCallback(
    (changed: () => void) => {
      const unsubscribe = [
        domicile.browser.on("change", changed),
        domicile.portals.on("change", changed),
      ];
      return () => {
        for (const stop of unsubscribe) {
          stop();
        }
      };
    },
    [domicile],
  );
  // A string, so the snapshot is the same while the list is.
  const shared = useSyncExternalStore(subscribe, () =>
    [
      ...(domicile.portals.capturing ?? []).flatMap(windowsCast),
      ...(domicile.browser.windows ?? [])
        .filter(({ isShared }) => isShared)
        .map(({ id }) => browserWindowId(id)),
    ].join("\n"),
  );
  return useMemo(
    () => new Set(shared === "" ? [] : shared.split("\n")),
    [shared],
  );
};

/** Ends every share of window `id`, whichever application or page made it. */
export const stopSharing = (
  domicile: Pick<Domicile, "browser" | "portals">,
  id: string,
): void => {
  for (const session of domicile.portals.capturing ?? []) {
    if (windowsCast(session).includes(id)) {
      domicile.portals.stopCapturing(session.id);
    }
  }
  const page = domicile.browser.windows?.find(
    (window) => window.isShared && window.id === browserIdOf(id),
  );
  if (page !== undefined) {
    domicile.browser.stopSharing(page.id);
  }
};

/** The names of the workspaces with a window in `shared`, seen or not. */
export const workspacesShared = (
  state: Pick<WindowState, "workspaces">,
  shared: ReadonlySet<string>,
): readonly string[] =>
  state.workspaces
    .filter((workspace) => windowsOn(workspace).some((id) => shared.has(id)))
    .map(({ name }) => name);

/** The window ids of the windows `session` casts. */
const windowsCast = (session: Capturing): readonly string[] =>
  session.kind === CapturingKind.ScreenCast
    ? session.sources.flatMap(windowOf)
    : [];

const windowOf = (source: Captured): readonly string[] => {
  switch (source.kind) {
    case CapturedKind.Window:
      return [appWindowId(source.id)];
    case CapturedKind.BrowserWindow:
      return [browserWindowId(source.id)];
    case CapturedKind.Desk:
    case CapturedKind.Monitor:
    case CapturedKind.Region:
      return [];
  }
};
