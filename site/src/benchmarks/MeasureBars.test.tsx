import { expect, test } from "bun:test";
import { render, screen, within } from "@testing-library/react";

import { MeasureBars } from "./MeasureBars";
import { NIGHT } from "./night";

test("lists every desktop with its median, Domicile first", () => {
  render(
    <MeasureBars measure={NIGHT.measures.browserLaunch} preliminary={false} />,
  );

  const rows = within(
    screen.getByRole("figure", { name: /Open a browser/ }),
  ).getAllByRole("listitem");
  expect(rows.map((row) => row.textContent)).toEqual([
    "Domicile1.27 s",
    "GNOME3.12 s",
    "Hyprland3.01 s",
    "Plasma3.61 s",
    "Sway3.4 s",
  ]);
});

test("says when the numbers are preliminary", () => {
  render(<MeasureBars measure={NIGHT.measures.browserLaunch} preliminary />);

  expect(
    screen.getByText(/lower is better \(preliminary\)/),
  ).toBeInTheDocument();
});
