import { describe, expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";

import type { Measure } from "../benchmarks/compare";
import type { Night } from "../benchmarks/night";
import { NIGHT } from "../benchmarks/night";
import { Compositor } from "./Compositor";
import { Electron } from "./Electron";
import { Faster } from "./Faster";

/** `NIGHT` with Domicile's median on `measure` moved to `median`. */
const withDomicile = (
  measure: keyof Night["measures"],
  median: number,
): Night => {
  const was: Measure = NIGHT.measures[measure];
  return {
    ...NIGHT,
    measures: {
      ...NIGHT.measures,
      [measure]: {
        ...was,
        values: {
          ...was.values,
          domicile: { max: median, median, min: median },
        },
      },
    },
  };
};

describe("Compositor", () => {
  test("says what Domicile is in its first line", () => {
    render(<Compositor where="page" />);

    expect(
      screen.getByText(
        /Domicile is a Wayland compositor and desktop platform made from Chromium/,
      ),
    ).toBeInTheDocument();
  });

  test("in a desk window, owns up to the computer being the only fake part", () => {
    render(<Compositor where="window" />);

    expect(
      screen.getByText(/The only fake part is the computer/),
    ).toBeInTheDocument();
  });
});

describe("Faster", () => {
  test("claims how much faster a browser opens when the night shows it", () => {
    render(<Faster night={withDomicile("browserLaunch", 1)} />);

    expect(screen.getByText(/opens 2.7× faster/)).toBeInTheDocument();
  });

  test("claims nothing when the night shows no clear win", () => {
    render(<Faster night={withDomicile("browserLaunch", 2.8)} />);

    expect(screen.queryByText(/faster than on/)).not.toBeInTheDocument();
  });
});

describe("Electron", () => {
  test("claims the memory saved when the night shows it", () => {
    render(<Electron night={withDomicile("busyMemory", 1500)} />);

    expect(screen.getByText(/% less memory/)).toBeInTheDocument();
  });

  test("claims nothing when the night shows no clear win", () => {
    render(<Electron night={withDomicile("busyMemory", 2050)} />);

    expect(screen.queryByText(/% less memory/)).not.toBeInTheDocument();
  });
});
