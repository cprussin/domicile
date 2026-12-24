import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { ShellPicker } from "./ShellPicker";

const SHELLS = [
  { name: "Manganese", picture: "/m.png", pitch: "Tiling, in React." },
  { name: "Atlas", picture: "/a.png", pitch: "Windows on a map." },
];

test("shows the first desktop, and another once it's picked", async () => {
  render(<ShellPicker shells={SHELLS} />);

  expect(screen.getByText("Tiling, in React.")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Atlas" }));
  expect(screen.getByRole("img")).toHaveAttribute("src", "/a.png");
  expect(screen.getByRole("button", { name: "Atlas" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});
