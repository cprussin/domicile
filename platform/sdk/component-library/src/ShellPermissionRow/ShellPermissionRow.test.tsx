import { describe, expect, it, mock } from "bun:test";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { ShellPermissionRow } from "./ShellPermissionRow";

const unheard = () => {
  throw new Error("The switch was not touched");
};

describe(ShellPermissionRow, () => {
  it("says what the permission does and takes in", () => {
    render(
      <ShellPermissionRow
        checked={false}
        onCheckedChange={unheard}
        permission="clipboard-history"
      />,
    );
    const toggle = screen.getByRole("switch", { name: "See what you copy" });
    expect(toggle).not.toBeChecked();
    expect(toggle).toHaveAccessibleDescription("Including passwords you copy.");
  });

  it("quotes the shell on why", () => {
    render(
      <ShellPermissionRow
        checked
        onCheckedChange={unheard}
        permission="screen"
        says={{ reason: "For the Record button", shell: "Harbor" }}
      />,
    );
    expect(
      screen.getByText("Harbor says: “For the Record button”"),
    ).toBeInTheDocument();
  });

  it("names the one website it is for", () => {
    render(
      <ShellPermissionRow
        checked={false}
        onCheckedChange={unheard}
        permission="signed-in-pages"
        site="https://mail.google.com"
      />,
    );
    expect(
      screen.getByRole("switch", { name: "Use mail.google.com as you" }),
    ).toBeInTheDocument();
  });

  it("quotes nobody when the shell gave no reason", () => {
    render(
      <ShellPermissionRow
        checked
        onCheckedChange={unheard}
        permission="screen"
      />,
    );
    expect(screen.queryByText(/says/u)).not.toBeInTheDocument();
  });

  it("tells of a switch the user flips", async () => {
    const changed = mock((_checked: boolean) => undefined);
    render(
      <ShellPermissionRow
        checked={false}
        onCheckedChange={(checked) => {
          changed(checked);
        }}
        permission="screen"
      />,
    );
    await userEvent.click(screen.getByRole("switch"));
    expect(changed.mock.calls).toEqual([[true]]);
  });

  it("warns of one that allows nearly everything", () => {
    const { container } = render(
      <>
        <ShellPermissionRow
          checked={false}
          onCheckedChange={unheard}
          permission="programs"
        />
        <ShellPermissionRow
          checked={false}
          onCheckedChange={unheard}
          permission="screen"
        />
      </>,
    );
    expect(
      [...container.children].map((row) => row.hasAttribute("data-warning")),
    ).toEqual([true, false]);
  });
});
