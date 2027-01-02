import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { DesktopPicker } from "./DesktopPicker";

const picker = () => {
  let closed = 0;
  render(
    <DesktopPicker
      current="atlas"
      onClose={() => {
        closed += 1;
      }}
    />,
  );
  return () => closed;
};

test("offers every other desktop", () => {
  picker();

  expect(
    screen.getAllByRole("link").map((link) => link.getAttribute("href")),
  ).toEqual(["/?desktop=manganese", "/?desktop=stipple", "/?desktop=nightjar"]);
});

test("the running desktop, and Escape, go back to it", async () => {
  const closed = picker();

  await userEvent.keyboard("{Escape}");
  expect(closed()).toBe(1);
  await userEvent.click(screen.getByRole("button", { name: /Atlas/ }));
  expect(closed()).toBe(2);
});
