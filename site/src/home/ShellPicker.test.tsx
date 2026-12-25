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

test("runs a desktop that can be tried, in a frame of its own, once asked", async () => {
  render(
    <ShellPicker
      shells={[
        ...SHELLS,
        {
          name: "Stipple",
          picture: "/s.png",
          pitch: "Dots.",
          tryAt: "/desk/try/stipple",
        },
      ]}
    />,
  );

  expect(screen.queryByRole("button", { name: /Try/ })).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Stipple" }));
  await userEvent.click(screen.getByRole("button", { name: "Try Stipple" }));

  expect(screen.getByTitle("Stipple, running")).toHaveAttribute(
    "src",
    "/desk/try/stipple",
  );
  expect(
    screen.getByRole("link", { name: "Open Stipple in a new tab" }),
  ).toHaveAttribute("href", "/desk/try/stipple");
  expect(
    screen.getByRole("link", { name: "Open Stipple in a new tab" }),
  ).toHaveFocus();

  await userEvent.click(screen.getByRole("button", { name: "Atlas" }));
  expect(screen.queryByTitle("Stipple, running")).toBeNull();
});
