import { describe, expect, it } from "bun:test";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { NavItem } from "./NavItem";

describe(NavItem, () => {
  it("marks the place shown, and no other", () => {
    render(
      <>
        <NavItem current icon={<svg data-testid="icon" />}>
          Home
        </NavItem>
        <NavItem current={false} icon={undefined}>
          Trash
        </NavItem>
      </>,
    );

    const home = screen.getByRole("button", { name: "Home" });
    expect(home).toHaveAttribute("aria-current", "page");
    expect(home).toContainElement(screen.getByTestId("icon"));
    expect(screen.getByRole("button", { name: "Trash" })).not.toHaveAttribute(
      "aria-current",
    );
  });

  it("goes there when clicked", async () => {
    const went: string[] = [];
    render(
      <NavItem
        current={false}
        icon={undefined}
        onClick={() => {
          went.push("Home");
        }}
      >
        Home
      </NavItem>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Home" }));

    expect(went).toStrictEqual(["Home"]);
  });
});
