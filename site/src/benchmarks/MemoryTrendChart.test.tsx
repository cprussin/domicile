import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";

import { MemoryTrendChart } from "./MemoryTrendChart";

test("says where Domicile uses more memory as well as where it uses less", () => {
  render(
    <MemoryTrendChart
      preliminary
      trend={{
        claim: "",
        rival: "Sway",
        steps: [
          { label: "Nothing open", other: 480, own: 700, percent: 46 },
          { label: "Browser", other: 862, own: 862, percent: 0 },
          { label: "Browser and Slack", other: 1330, own: 1258, percent: -5 },
        ],
        summary: "",
      }}
    />,
  );

  expect(screen.getAllByRole("listitem").map((row) => row.textContent)).toEqual(
    [
      "Nothing open46% more700 MiB on Domicile, 480 MiB on Sway",
      "BrowserEven862 MiB on Domicile, 862 MiB on Sway",
      "Browser and Slack5% less1,258 MiB on Domicile, 1,330 MiB on Sway",
    ],
  );
  expect(screen.getByText(/\(preliminary\)/)).toBeInTheDocument();
});
