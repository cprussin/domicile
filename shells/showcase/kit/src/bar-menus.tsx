// Menus the page a shell runs on adds to its bar, such as the website's
// choice of desktop. A shell shows them its own way.

import type { ReactNode } from "react";
import { createContext, useContext, useState } from "react";

import type { MenuItem } from "./page-commands";
import { ShownMenuList } from "./ShownMenuList";

export type BarMenu = {
  name: string;
  /** Its items, in groups a line goes between. */
  groups: readonly (readonly MenuItem[])[];
};

const BarMenus = createContext<readonly BarMenu[]>([]);

/** Gives the shell inside `menus` to add to its bar. */
export const BarMenusProvider = ({
  children,
  menus,
}: {
  children: ReactNode;
  menus: readonly BarMenu[];
}) => <BarMenus value={menus}>{children}</BarMenus>;

/** The menus to add to the bar, if any. */
export const useBarMenus = (): readonly BarMenu[] => useContext(BarMenus);

/**
 * A button for each of the bar's added menus, which drops its menu `by` pixels
 * from the bar's top, or above the bar when `above`.
 */
export const BarMenuButtons = ({
  above = false,
  by,
}: {
  above?: boolean;
  by: number;
}) => {
  const menus = useBarMenus();
  // The open menu's name, and where its button starts.
  const [open, setOpen] = useState<{ name: string; x: number }>();
  const down = menus.find(({ name }) => name === open?.name);
  return (
    <>
      {menus.map(({ name }) => (
        <button
          aria-expanded={name === open?.name}
          aria-haspopup="menu"
          data-bar-menu=""
          key={name}
          onClick={(event) => {
            // A press opens it on pointer down; this is Enter or Space.
            if (event.detail === 0) {
              setOpen({ name, x: event.currentTarget.offsetLeft });
            }
          }}
          onPointerDown={(event) => {
            // Keeps the keyboard in an open menu, which closes on losing it.
            event.preventDefault();
            setOpen(
              name === open?.name
                ? undefined
                : { name, x: event.currentTarget.offsetLeft },
            );
          }}
          type="button"
        >
          {name}
          <span aria-hidden="true"> ▾</span>
        </button>
      ))}
      {down === undefined ? undefined : (
        <ShownMenuList
          menu={{
            above,
            at: { x: open?.x ?? 0, y: by },
            close: () => {
              setOpen(undefined);
            },
            groups: down.groups,
          }}
        />
      )}
    </>
  );
};
