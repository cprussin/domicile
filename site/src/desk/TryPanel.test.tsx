import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { TryButton, TryPanel } from "./TryPanel";

test("the button opens the panel from itself", async () => {
  const pressed: HTMLElement[] = [];
  render(<TryButton onPress={(button) => pressed.push(button)} />);

  const button = screen.getByRole("button", { name: "Try it" });
  await userEvent.click(button);
  expect(pressed).toEqual([button]);
});

test("the panel has the command, the ways to install, and what to know first", () => {
  render(<TryPanel from={undefined} onClose={() => undefined} />);

  const panel = screen.getByRole("dialog", { name: "Try it tonight." });
  expect(panel).toHaveFocus();
  expect(panel).toHaveTextContent(
    "nix run github:cprussin/domicile/release#manganese",
  );
  expect(screen.getByRole("link", { name: "Fedora" })).toHaveAttribute(
    "href",
    "/docs/manganese/install",
  );
  expect(
    screen.getByRole("link", { name: "Before you run it" }),
  ).toHaveAttribute("href", "/docs/manganese/install#try-it-first");
});

test("Escape closes the panel, and hands the keyboard back to its button", async () => {
  let closed = 0;
  const from = document.createElement("button");
  document.body.append(from);
  render(
    <TryPanel
      from={from}
      onClose={() => {
        closed += 1;
      }}
    />,
  );

  await userEvent.keyboard("{Escape}");
  expect(closed).toBeGreaterThan(0);
  expect(from).toHaveFocus();
  from.remove();
});
