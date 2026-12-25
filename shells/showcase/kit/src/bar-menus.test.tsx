import { expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";

import { BarMenuButtons, BarMenusProvider } from "./bar-menus";

test("an added menu drops from its button, and runs what's picked", () => {
  const ran: string[] = [];
  render(
    <BarMenusProvider
      menus={[
        {
          groups: [[{ label: "Atlas", run: () => ran.push("atlas") }]],
          name: "Switch desktop",
        },
      ]}
    >
      <BarMenuButtons by={20} />
    </BarMenusProvider>,
  );

  fireEvent.pointerDown(screen.getByRole("button", { name: "Switch desktop" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Atlas" }));

  expect(ran).toEqual(["atlas"]);
});

test("a shell's bar has no added menus of its own", () => {
  render(<BarMenuButtons by={20} />);

  expect(screen.queryByRole("button")).toBeNull();
});
