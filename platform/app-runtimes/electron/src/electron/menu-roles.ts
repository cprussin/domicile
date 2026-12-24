/**
 * What the app's menu roles do to the focused window, as Electron's.
 *
 * @module
 */

import type { Role } from "./menu.ts";

/** The Edit menu's roles, which act at the window's page's focus. */
export type EditRole =
  | "undo"
  | "redo"
  | "cut"
  | "copy"
  | "paste"
  | "pasteAndMatchStyle"
  | "delete"
  | "selectAll";

/** What a role asks of a window: one of the app's BrowserWindows. */
export type RoleWindow = {
  readonly close: () => void;
  readonly isFullScreen: () => boolean;
  readonly minimize: () => void;
  readonly setFullScreen: (flag: boolean) => void;
  readonly webContents: Record<
    EditRole | "reload" | "toggleDevTools",
    () => void
  > & {
    readonly session: {
      readonly isSpellCheckerEnabled: () => boolean;
      readonly setSpellCheckerEnabled: (enabled: boolean) => void;
    };
    readonly getZoomLevel: () => number;
    readonly setZoomLevel: (level: number) => void;
  };
};

/** How far Electron's Zoom In and Zoom Out go, in zoom levels. */
const ZOOM_STEP = 0.5;

/** Zooms `window`'s page to what `to` makes of its zoom level. */
const zoom = (window: RoleWindow | null, to: (level: number) => number) => {
  if (window !== null) {
    const { getZoomLevel, setZoomLevel } = window.webContents;
    setZoomLevel(to(getZoomLevel()));
  }
};

/**
 * Each role a click can run, given the window it's over, or null when none is
 * focused, where it does nothing. `quit` quits the app, and `about` shows its
 * about panel. A role left out does nothing on Linux, in Electron too.
 */
export const windowRoles = (quit: () => void, about: () => void) =>
  ({
    about: () => {
      about();
    },
    close: (window) => window?.close(),
    copy: (window) => window?.webContents.copy(),
    cut: (window) => window?.webContents.cut(),
    delete: (window) => window?.webContents.delete(),
    // The engine has no reload that skips the cache yet.
    forceReload: (window) => window?.webContents.reload(),
    minimize: (window) => window?.minimize(),
    paste: (window) => window?.webContents.paste(),
    pasteAndMatchStyle: (window) => window?.webContents.pasteAndMatchStyle(),
    quit: () => {
      quit();
    },
    redo: (window) => window?.webContents.redo(),
    reload: (window) => window?.webContents.reload(),
    resetZoom: (window) => zoom(window, (_level) => 0),
    selectAll: (window) => window?.webContents.selectAll(),
    toggleDevTools: (window) => window?.webContents.toggleDevTools(),
    togglefullscreen: (window) => window?.setFullScreen(!window.isFullScreen()),
    toggleSpellChecker: (window) => {
      if (window !== null) {
        const { session } = window.webContents;
        session.setSpellCheckerEnabled(!session.isSpellCheckerEnabled());
      }
    },
    undo: (window) => window?.webContents.undo(),
    zoomIn: (window) => zoom(window, (level) => level + ZOOM_STEP),
    zoomOut: (window) => zoom(window, (level) => level - ZOOM_STEP),
  }) satisfies Partial<Record<Role, (window: RoleWindow | null) => void>>;
