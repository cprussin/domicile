// The action for a chosen launcher row: run an app, open a file, ask what to
// open it with, browse to a URL, or switch to an open window. `choices.ts`
// builds the rows.

import type { WebApp } from "./found-apps";

/** The kind of launch. */
export enum LaunchKind {
  Ran,
  WebAppOpened,
  Opened,
  OpenedWith,
  Browsed,
  Switched,
}

export const Launch = {
  /**
   * Open `url` in a browser window on the desktop, private or not, in
   * browser profile `profile` or with none its site's.
   */
  Browsed: (url: string, isPrivate: boolean, profile?: string) => ({
    isPrivate,
    kind: LaunchKind.Browsed as const,
    profile,
    url,
  }),
  /**
   * Open `path` with the user's default application.
   *
   * Relative to home (as the host reports paths) or absolute.
   */
  Opened: (path: string) => ({ kind: LaunchKind.Opened as const, path }),
  /** Ask which application to open `path` with, as `Opened` reads it. */
  OpenedWith: (path: string) => ({
    kind: LaunchKind.OpenedWith as const,
    path,
  }),
  /** Start the application whose desktop file ID is `desktopFileId`. */
  Ran: (desktopFileId: string) => ({
    desktopFileId,
    kind: LaunchKind.Ran as const,
  }),
  /**
   * Show window `id`, on its workspace and in its tab, and give it the
   * keyboard.
   */
  Switched: (id: string) => ({ id, kind: LaunchKind.Switched as const }),
  /** Open or bring up web app `app`'s one window. */
  WebAppOpened: (app: WebApp) => ({
    app,
    kind: LaunchKind.WebAppOpened as const,
  }),
};

export type Launch = ReturnType<(typeof Launch)[keyof typeof Launch]>;
