import type { OpenWindow } from "@domicile-desktop/manganese-launcher/open-window";
import type { ShellWindow } from "@domicile-desktop/manganese-window-management/window";
import {
  siteOf,
  WindowKind,
  windowIconOf,
} from "@domicile-desktop/manganese-window-management/window";

/**
 * The windows the launcher offers to switch to: each on a workspace, in
 * `windows`' order. `workspaceOf` names the workspace holding a window, or
 * gives `undefined` for one on none, such as a scratchpad window.
 */
export const launcherWindowsOf = (
  windows: readonly ShellWindow[],
  workspaceOf: (id: string) => string | undefined,
  clientIcons: ReadonlyMap<string, string>,
): readonly OpenWindow[] =>
  windows.flatMap((window) => {
    const workspace = workspaceOf(window.id);
    return workspace === undefined
      ? []
      : [
          {
            icon: windowIconOf(window, clientIcons),
            id: window.id,
            isPage: window.kind === WindowKind.Browser,
            isPrivate: window.kind === WindowKind.Browser && window.isPrivate,
            site: siteShownFor(window),
            title: window.title,
            workspace,
          },
        ];
  });

/**
 * A browser window's site; a client's window, or a blank page, has none.
 * `siteOf` would throw on a blank page's `""`.
 */
const siteShownFor = (window: ShellWindow): string | undefined =>
  window.kind === WindowKind.Browser && window.url !== ""
    ? siteOf(window.url)
    : undefined;
