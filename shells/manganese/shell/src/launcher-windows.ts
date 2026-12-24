import type { OpenWindow } from "@domicile-desktop/manganese-launcher/open-window";
import type { ShellWindow } from "@domicile-desktop/manganese-window-management/window";
import {
  applicationOf,
  siteOf,
  WindowKind,
  windowIconOf,
} from "@domicile-desktop/manganese-window-management/window";
import type { WindowState } from "@domicile-desktop/manganese-window-management/window-state";

/**
 * The windows the launcher offers to switch to: each on a workspace, the most
 * recently used first, then those never used, and the current one last, since
 * the user is already in it.
 *
 * - `workspaceOf` names the workspace holding a window, or gives `undefined`
 *   for one on none, such as a scratchpad window.
 * - `nameOf` names an application by its desktop entry id.
 */
export const launcherWindowsOf = (
  desk: Pick<WindowState, "recent" | "windows"> & {
    activeId: string | undefined;
  },
  workspaceOf: (id: string) => string | undefined,
  clientIcons: ReadonlyMap<string, string>,
  nameOf: (application: string) => string,
): readonly OpenWindow[] =>
  byLastUse(desk).flatMap((window) => {
    const workspace = workspaceOf(window.id);
    return workspace === undefined
      ? []
      : [
          {
            icon: windowIconOf(window, clientIcons),
            id: window.id,
            isPage: isPage(window),
            isPrivate: window.kind === WindowKind.Browser && window.isPrivate,
            profile:
              window.kind === WindowKind.Browser ? window.profile : undefined,
            ...namesOf(window, nameOf),
            workspace,
          },
        ];
  });

const byLastUse = ({
  activeId,
  recent,
  windows,
}: Parameters<typeof launcherWindowsOf>[0]): readonly ShellWindow[] => {
  const rankOf = ({ id }: ShellWindow): number => {
    if (id === activeId) {
      return recent.length + 1;
    } else {
      const at = recent.indexOf(id);
      return at === -1 ? recent.length : at;
    }
  };
  return windows.toSorted((a, b) => rankOf(a) - rankOf(b));
};

/** Whether `window` is a page, not an app's window or an extension's popup. */
const isPage = (window: ShellWindow): boolean =>
  window.kind === WindowKind.Browser &&
  !window.isApp &&
  window.popupWindow === undefined;

/**
 * A window's title and source: its application's name, else its page's site.
 * An untitled window goes by its source alone.
 */
const namesOf = (
  window: ShellWindow,
  nameOf: (application: string) => string,
): Pick<OpenWindow, "source" | "title"> => {
  const application = applicationOf(window);
  const source =
    application === "" ? siteShownFor(window) : nameOf(application);
  return window.title === "" || window.title === source
    ? { source: undefined, title: source ?? nameOf(application) }
    : { source, title: window.title };
};

/** The site of a web page; any other window, or a blank page, has none. */
const siteShownFor = (window: ShellWindow): string | undefined =>
  window.kind === WindowKind.Browser && /^https?:/.test(window.url)
    ? siteOf(window.url)
    : undefined;
