import { describe, expect, it } from "bun:test";
import { fireEvent, render } from "@testing-library/react";

import { css } from "../styled-system/css";
import { StripButtons } from "./StripButtons";

const nothing = () => undefined;

const buttonsProps = {
  floating: false,
  fullscreen: false,
  onFloat: nothing,
  onFullscreen: nothing,
  rect: { height: 30, width: 400, x: 200, y: 0 },
} as const;

describe("StripButtons", () => {
  it("floats the group", async () => {
    await new Promise<void>((resolve) => {
      const { getByRole } = render(
        <StripButtons {...buttonsProps} onFloat={resolve} />,
      );
      fireEvent.click(getByRole("button", { name: "Float group" }));
    });
  });

  it("fills the screen with the group", async () => {
    await new Promise<void>((resolve) => {
      const { getByRole } = render(
        <StripButtons {...buttonsProps} onFullscreen={resolve} />,
      );
      fireEvent.click(getByRole("button", { name: "Maximize group" }));
    });
  });

  it("offers to tile a floating group and give a fullscreen one back", () => {
    const { queryByRole } = render(
      <StripButtons {...buttonsProps} floating fullscreen />,
    );

    expect(queryByRole("button", { name: "Tile group" })).not.toBeNull();
    expect(queryByRole("button", { name: "Restore group" })).not.toBeNull();
  });

  // Level with the tabs, which `tabInset` lifts off the strip's bottom line.
  it("sits level with the tabs whatever the tab inset", () => {
    const { getByRole } = render(<StripButtons {...buttonsProps} />);

    expect(
      getByRole("button", { name: "Float group" }).parentElement?.className,
    ).toContain(css({ insetBlockEnd: "calc(1px + {spacing.tabInset})" }));
  });
});
