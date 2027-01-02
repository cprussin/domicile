import { describe, expect, it, mock } from "bun:test";
import type { Seat } from "@domicile-desktop/sdk/desktop/seats";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { css } from "../styled-system/css";
import { AgentSeats } from "./AgentSeats";

/** The window the agent works in, and one beside it that is the user's. */
const REPORT = {
  appId: "report",
  depth: 4,
  frame: { height: 300, width: 400, x: 500, y: 40 },
  id: "app:report",
};
const NOTES = {
  appId: "notes",
  depth: 0,
  frame: { height: 300, width: 400, x: 0, y: 40 },
  id: "app:notes",
};

/** A floating window across both monitors. */
const ACROSS = {
  appId: "across",
  depth: 8,
  frame: { height: 400, width: 400, x: 800, y: 400 },
  id: "app:across",
};

/** Two monitors side by side, the right one smaller and lower. */
const SCREENS = {
  "DP-1": { height: 1080, width: 1000, x: 0, y: 0 },
  "eDP-1": { height: 600, width: 800, x: 1000, y: 480 },
};

const transitionEnd = (element: Element, propertyName: string) => {
  // happy-dom's `TransitionEvent` drops `propertyName`.
  const event = new Event("transitionend", { bubbles: true });
  Object.defineProperty(event, "propertyName", { value: propertyName });
  fireEvent(element, event);
};

const seat = (overrides: Partial<Seat> = {}): Seat => ({
  asking: undefined,
  focused: "report",
  holds: ["report"],
  id: "agent-3",
  name: "Claude Code",
  pointer: { x: 600, y: 100 },
  taken: [],
  ...overrides,
});

const seats = (
  list: readonly Seat[],
  onGiveBack: (appId: string) => void = () => undefined,
  onAnswer: (seatId: string, appId: string, handOver: boolean) => void = () =>
    undefined,
  onStop: (seatId: string) => void = () => undefined,
) =>
  render(
    <AgentSeats
      onAnswer={onAnswer}
      onGiveBack={onGiveBack}
      onStop={onStop}
      screens={SCREENS}
      seats={list}
      windows={[NOTES, REPORT, ACROSS]}
    />,
  );

describe("AgentSeats", () => {
  it("draws the agent's pointer, named, where it points in a window it uses", () => {
    const { container } = seats([seat()]);

    const pointer = container.querySelector<HTMLElement>(
      "[data-agent-pointer]",
    );
    expect(pointer?.textContent).toBe("Claude Code");
    expect(pointer?.style.insetInlineStart).toBe("600px");
    expect(pointer?.style.insetBlockStart).toBe("100px");
  });

  it("keeps the agent's pointer on the monitor it points at", () => {
    const { container } = seats([
      seat({ holds: ["across"], pointer: { x: 1000, y: 600 } }),
    ]);

    const pointer = container.querySelector<HTMLElement>(
      "[data-agent-pointer]",
    );
    expect(pointer?.style.insetInlineStart).toBe("0px");
    expect(pointer?.style.insetBlockStart).toBe("120px");
    const monitor = pointer?.parentElement;
    expect(monitor?.className).toContain(css({ overflow: "clip" }));
    expect(monitor?.style.insetInlineStart).toBe("1000px");
    expect(monitor?.style.insetBlockStart).toBe("480px");
    expect(monitor?.style.inlineSize).toBe("800px");
    expect(monitor?.style.blockSize).toBe("600px");
  });

  it("hides the agent's pointer where no monitor is", () => {
    const { container } = seats([
      seat({ holds: ["across"], pointer: { x: 1100, y: 470 } }),
    ]);

    expect(container.querySelector("[data-agent-pointer]")).toBeNull();
  });

  it("grays the agent's arrow and name over a window the user took", () => {
    const { container } = seats([seat({ holds: [], taken: ["report"] })]);

    const pointer = container.querySelector("[data-agent-pointer]");
    expect(pointer?.hasAttribute("data-paused")).toBe(true);
    expect(pointer?.querySelector("svg")?.getAttribute("class")).toContain(
      css({ "[data-paused] > &": { fill: "agentPointerPaused" } }),
    );
    expect(pointer?.querySelector("span")?.className).toContain(
      css({
        "[data-paused] > &": { backgroundColor: "agentPointerPaused" },
      }),
    );
  });

  it("hides the agent's pointer over a window it doesn't use", () => {
    const { container } = seats([seat({ pointer: { x: 100, y: 100 } })]);

    expect(container.querySelector("[data-agent-pointer]")).toBeNull();
  });

  it("hides the agent's pointer before it first points", () => {
    const { container } = seats([seat({ pointer: undefined })]);

    expect(container.querySelector("[data-agent-pointer]")).toBeNull();
  });

  it("tells the user a window they took is theirs, and gives it back", async () => {
    const onGiveBack = mock((_appId: string) => undefined);
    seats(
      [seat({ focused: undefined, holds: [], taken: ["report"] })],
      onGiveBack,
    );

    expect(screen.getByText("You're using this window")).toBeDefined();
    expect(
      screen.getByText("Claude Code is paused here until you give it back."),
    ).toBeDefined();
    await userEvent.click(
      screen.getByRole("button", { name: "Give back to Claude Code" }),
    );
    expect(onGiveBack.mock.calls).toStrictEqual([["report"]]);
  });

  it("stops the agent from the banner of a window the user took, which it can't hide", async () => {
    const onStop = mock((_seatId: string) => undefined);
    seats(
      [seat({ holds: [], taken: ["report"] })],
      undefined,
      undefined,
      onStop,
    );

    expect(screen.queryByRole("button", { name: "Hide" })).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: "Stop Claude Code" }),
    );
    expect(onStop.mock.calls).toStrictEqual([["agent-3"]]);
  });

  it("slides the banner out once the window is given back, then drops it", () => {
    const { rerender } = seats([seat({ taken: ["report"] })]);

    rerender(
      <AgentSeats
        onAnswer={() => undefined}
        onGiveBack={() => undefined}
        onStop={() => undefined}
        screens={SCREENS}
        seats={[seat()]}
        windows={[NOTES, REPORT]}
      />,
    );
    const banner = screen.getByRole("status");
    expect(banner.hasAttribute("data-leaving")).toBe(true);
    expect(banner.hasAttribute("inert")).toBe(true);

    transitionEnd(banner, "translate");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("grays the agent's pointer over a window the user took from it", () => {
    const { container } = seats([seat({ taken: ["report"] })]);

    expect(
      container
        .querySelector("[data-agent-pointer]")
        ?.hasAttribute("data-paused"),
    ).toBe(true);
  });

  it("asks the user for the window they're in, saying why, and hands it over", async () => {
    const onAnswer = mock(
      (_seatId: string, _appId: string, _handOver: boolean) => undefined,
    );
    seats(
      [seat({ asking: { why: "To fill in the form.", window: "notes" } })],
      () => undefined,
      onAnswer,
    );

    expect(
      screen.getByText("Claude Code wants to use this window"),
    ).toBeDefined();
    expect(screen.getByText("“To fill in the form.”")).toBeDefined();
    await userEvent.click(
      screen.getByRole("button", { name: "Hand over to Claude Code" }),
    );
    expect(onAnswer.mock.calls).toStrictEqual([["agent-3", "notes", true]]);
  });

  it("says not now to an agent asking for a window", async () => {
    const onAnswer = mock(
      (_seatId: string, _appId: string, _handOver: boolean) => undefined,
    );
    seats(
      [seat({ asking: { why: "To fill in the form.", window: "notes" } })],
      () => undefined,
      onAnswer,
    );

    await userEvent.click(screen.getByRole("button", { name: "Not now" }));
    expect(onAnswer.mock.calls).toStrictEqual([["agent-3", "notes", false]]);
  });

  it("asks for a window the user took back in place of its amber banner", async () => {
    const onAnswer = mock(
      (_seatId: string, _appId: string, _handOver: boolean) => undefined,
    );
    seats(
      [
        seat({
          asking: { why: "To finish the report.", window: "report" },
          holds: [],
          taken: ["report"],
        }),
      ],
      () => undefined,
      onAnswer,
    );

    expect(screen.queryByText("You're using this window")).toBeNull();
    expect(
      screen.getByText("Claude Code asks for this window back"),
    ).toBeDefined();
    await userEvent.click(
      screen.getByRole("button", { name: "Give back to Claude Code" }),
    );
    expect(onAnswer.mock.calls).toStrictEqual([["agent-3", "report", true]]);
  });

  it("draws nothing for a window that isn't on screen", () => {
    const { container } = seats([
      seat({ holds: ["elsewhere"], pointer: undefined, taken: ["gone"] }),
    ]);

    expect(container.childElementCount).toBe(0);
  });
});
