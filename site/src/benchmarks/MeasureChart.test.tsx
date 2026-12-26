import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";

import { MeasureChart } from "./MeasureChart";

test("shows a note's code as code, not backticks", () => {
  render(
    <MeasureChart
      table={{
        note: "Starts with `domicile open` at once.",
        rows: [
          {
            desktop: "domicile",
            mark: "",
            max: 1,
            median: 1,
            min: 1,
            unit: "s",
            workload: "rest",
          },
        ],
        title: "Browser",
      }}
    />,
  );

  expect(screen.getByText("domicile open").tagName).toBe("CODE");
  expect(screen.queryByText(/`/)).toBeNull();
});
