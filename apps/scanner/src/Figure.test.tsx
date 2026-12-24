import { describe, expect, it } from "bun:test";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { Figure } from "./Figure";

/** What the figure takes once `typed` over it. */
const taken = (typed: string, step?: number) =>
  new Promise<number>((resolve) => {
    render(
      <Figure
        label="Quality"
        max={100}
        min={10}
        onChange={resolve}
        step={step}
        value={80}
      />,
    );
    userEvent
      .type(
        screen.getByRole("textbox", { name: "Quality" }),
        `${typed}{Enter}`,
        {
          initialSelectionEnd: 2,
          initialSelectionStart: 0,
        },
      )
      .catch((error: unknown) => {
        throw error;
      });
  });

describe("Figure", () => {
  it("rounds to its step", async () => {
    expect(await taken("70.4", 1)).toBe(70);
  });

  it("takes a fraction when it has no step", async () => {
    expect(await taken("70.4")).toBe(70.4);
  });
});
