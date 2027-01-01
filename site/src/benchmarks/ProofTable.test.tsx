import { expect, test } from "bun:test";
import { render, screen, within } from "@testing-library/react";

import { NIGHT } from "./night";
import { ProofTable } from "./ProofTable";

test("marks the best median of each measure, whichever desktop has it", () => {
  render(<ProofTable night={NIGHT} />);

  const best = (label: string) =>
    within(screen.getByRole("row", { name: new RegExp(label) }))
      .getAllByRole("cell")
      .filter((cell) => cell.dataset.best === "true")
      .map((cell) => cell.textContent);
  expect(best("Open a browser")).toEqual(["1.27 s"]);
  expect(best("Memory with nothing open")).toEqual(["482 MiB"]);
});

test("says a night that isn't final is preliminary, and links its results", () => {
  render(<ProofTable night={NIGHT} />);

  expect(screen.getByText(/Preliminary/)).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: /benchmarks-108-1/ }),
  ).toHaveAttribute(
    "href",
    "https://github.com/cprussin/domicile/releases/tag/benchmarks-108-1",
  );
});
