// The applications installed on the desk, which the compositor reads from
// the desktop entries in the XDG data directories, which open a file, how
// each is named and drawn, the desk's terminal, and starting them.
// See docs/SHELL-SYSTEM-ACCESS.md.

import type { System } from "./system-calls";

/** Refused while the desktop is locked, and to an app module. */
export type Apps = {
  /**
   * The applications installed on the desk, from the desktop entries in the XDG
   * data directories: an ID in an earlier directory hides the same ID in later
   * ones. Read anew on each call. To name a window's app, use
   * {@link Apps.names}: a window's ID can leave out the entry's `.desktop`.
   */
  installed: System["apps"];
  /**
   * What opens the file or folder at `path`: the application `domicile open`
   * runs first, then each type's `mimeapps.list` defaults and the rest that
   * declare it, nearest type first. A text file nothing opens by its type
   * offers text/plain's.
   */
  openers: System["openers"];
  /**
   * The desktop file IDs `mimeapps.list` sets as `contentType`'s default, most
   * preferred first, installed or not.
   */
  defaults: System["defaultApps"];
  /**
   * Each of `ids`, an app ID as a window, a portal or a notification names an
   * application, named and drawn by its desktop entry: the one whose desktop
   * file ID it is, else the first whose ID, `StartupWMClass` or `Name` is it
   * or its last reverse-DNS part. With none, it is named by that part.
   */
  names: System["appNames"];
  /**
   * The icons found for `names`, each an icon theme's name or an absolute path,
   * each found once. A name with none falls back to its `-symbolic` one; one
   * with no drawable icon is left out.
   */
  icons: System["icons"];
  /**
   * The terminal the desk's config names: an argv that opens one, and runs an
   * argv put after it. None when it names none.
   */
  terminal: System["deskTerminal"];
  /**
   * Shows the file or folder at `path`, relative to the home or absolute, in
   * its folder: picked in Files, or the folder alone in the application the
   * user opens folders with. `NotFound` when there is no such file.
   */
  showInFolder: System["showInFolder"];
  /**
   * Starts the application whose desktop file id is `id`, `.desktop` included,
   * as {@link Apps.installed} lists it. `from` names where the launch started,
   * such as `"launcher"`; the window that answers it says so in its
   * `launchedFrom`. Resolves once it is starting: the desktop itself says when
   * one cannot.
   */
  open: System["openApp"];
  /**
   * Opens the file or folder at `path`, relative to the home or absolute, with
   * the application `domicile open` runs for it, or with `app`, the desktop
   * file ID of one {@link Apps.openers} lists. `from` is as in
   * {@link Apps.open}. `NotFound` when nothing opens it.
   */
  openFile: System["openFile"];
  /**
   * Opens the address `url` as `domicile open` does: in a browser window, in
   * the page that claims its scheme, or with the application for it. A `file:`
   * address is refused; {@link Apps.openFile} opens files.
   */
  openLink: System["openAddress"];
  /**
   * Starts the terminal the desk's config names; `NotFound` when it names none.
   */
  openTerminal: System["openTerminal"];
  /**
   * The desktop file ID of the application that opens the address `url`: none
   * when nothing installed does, or when it opens in a browser window or one of
   * Domicile's own apps.
   */
  linkOpener: System["addressOpener"];
  /**
   * Runs the program the config's `commands` names `name`. `from` is as in
   * {@link Apps.open}. `NotFound` when the config has no such command.
   */
  runCommand: System["runCommand"];
};

export const apps = (
  calls: Pick<
    System,
    | "addressOpener"
    | "appNames"
    | "apps"
    | "defaultApps"
    | "deskTerminal"
    | "icons"
    | "openAddress"
    | "openApp"
    | "openFile"
    | "openTerminal"
    | "openers"
    | "runCommand"
    | "showInFolder"
  >,
): Apps => ({
  defaults: (contentType) => calls.defaultApps(contentType),
  icons: (names, query) => calls.icons(names, query),
  installed: () => calls.apps(),
  linkOpener: (url) => calls.addressOpener(url),
  names: (ids) => calls.appNames(ids),
  open: (id, from) => calls.openApp(id, from),
  openers: (path) => calls.openers(path),
  openFile: (path, options) => calls.openFile(path, options),
  openLink: (url) => calls.openAddress(url),
  openTerminal: (from) => calls.openTerminal(from),
  runCommand: (name, from) => calls.runCommand(name, from),
  showInFolder: (path) => calls.showInFolder(path),
  terminal: () => calls.deskTerminal(),
});
