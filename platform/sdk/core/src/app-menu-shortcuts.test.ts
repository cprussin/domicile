import { describe, expect, it } from "bun:test";

import { acceleratedBy } from "./app-menu";
import { appMenuShortcuts } from "./app-menu-shortcuts";

const entry = (fields: object) => ({
  checked: false,
  enabled: true,
  label: "",
  type: "normal",
  visible: true,
  ...fields,
});

const shortcuts = (entries: object[]) =>
  appMenuShortcuts(JSON.stringify(entries));

describe(appMenuShortcuts, () => {
  it("lists the enabled entries with keys, hidden ones last", () => {
    expect(
      shortcuts([
        entry({
          id: 1,
          submenu: [entry({ accelerator: "Ctrl+A", id: 2 })],
          type: "submenu",
          visible: false,
        }),
        entry({ accelerator: "Ctrl+B", id: 3, visible: false }),
        entry({
          id: 4,
          submenu: [
            entry({ accelerator: "Ctrl+C", id: 5 }),
            entry({ accelerator: "Ctrl+D", enabled: false, id: 6 }),
            entry({ id: 7 }),
          ],
          type: "submenu",
        }),
      ]).map(({ id }) => id),
    ).toEqual([5, 2, 3]);
  });

  it("runs the entry that names Shift, not one whose + Shift types", () => {
    const pressed = acceleratedBy(
      shortcuts([
        entry({ accelerator: "Ctrl+Plus", id: 1 }),
        entry({ accelerator: "Ctrl+Shift+=", id: 2 }),
      ]),
      {
        altKey: false,
        code: "Equal",
        ctrlKey: true,
        key: "+",
        metaKey: false,
        shiftKey: true,
      },
    );

    expect(pressed?.id).toBe(2);
  });
});
