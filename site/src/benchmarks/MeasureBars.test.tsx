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
    "Domicile1.34 s",
    "GNOME2.75 s",
    "Hyprland2.8 s",
    "Plasma2.89 s",
    "Sway2.85 s",
  ]);
});

test("says when the numbers are preliminary", () => {
  render(<MeasureBars measure={NIGHT.measures.browserLaunch} preliminary />);

  expect(
    screen.getByText(/lower is better \(preliminary\)/),
  ).toBeInTheDocument();
});
