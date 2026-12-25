// What the accelerators of an Electron app window's menu bar run, hidden
// entries among them. See "Menu bars" in docs/SHELL-BROWSER-WINDOWS.md.

import { z } from "zod";
import type { AppMenuEntry, Written } from "./app-menu";
import { itemOf, MenuEntryKind, writtenSchema } from "./app-menu";

/**
 * The entries of `menu`, a browser window's `menu`, for `acceleratedBy` to
 * find the one a key runs. An app's hidden entries keep their keys, as in
 * Electron on Linux.
 *
 * `acceleratedBy` takes the first that matches: a shown entry comes before a
 * hidden one, and one that names Shift before one whose `+` Shift types.
 */
export const appMenuShortcuts = (menu: string): readonly AppMenuEntry[] =>
  shortcutsIn(z.array(writtenSchema).parse(JSON.parse(menu)))
    .toSorted((a, b) => rank(a) - rank(b))
    .map(({ item }) => ({ ...item, kind: MenuEntryKind.Item }));

type Shortcut = { item: ReturnType<typeof itemOf>; shown: boolean };

const rank = ({ item, shown }: Shortcut) =>
  (shown ? 0 : 2) + (item.accelerator?.shift === true ? 0 : 1);

/** The enabled entries with keys in `written` and its enabled submenus. */
const shortcutsIn = (written: readonly Written[], shown = true): Shortcut[] =>
  written
    .filter(({ enabled }) => enabled)
    .flatMap((entry) => {
      const entryShown = shown && entry.visible;
      if (entry.submenu === undefined) {
        return entry.accelerator === undefined
          ? []
          : [{ item: itemOf(entry), shown: entryShown }];
      } else {
        return shortcutsIn(entry.submenu, entryShown);
      }
    });
