import { describe, expect, it } from "bun:test";
import { createEvent, fireEvent, render, screen } from "@testing-library/react";

import { useWheelSteps } from "./use-wheel-steps";

const Wheel = ({ onStep }: { onStep: (direction: -1 | 1) => void }) => {
  const turn = useWheelSteps(onStep);
  return (
    <button
      onWheel={({ deltaY, nativeEvent: { wheelDeltaY } }) => {
        turn(deltaY, wheelDeltaY);
      }}
      type="button"
    />
  );
};

/** The steps that `deltas` make, scrolled in order. */
const stepsOf = (
  deltas: readonly {
    deltaX?: number;
    deltaY: number;
    /** Chromium's, which the tests' DOM leaves out. */
    wheelDeltaY?: number;
  }[],
) => {
  const steps: number[] = [];
  render(
    <Wheel
      onStep={(direction) => {
        steps.push(direction);
      }}
    />,
  );
  for (const { wheelDeltaY, ...delta } of deltas) {
    const button = screen.getByRole("button");
    const event = createEvent.wheel(button, delta);
    if (wheelDeltaY !== undefined) {
      Object.defineProperty(event, "wheelDeltaY", { value: wheelDeltaY });
    }
    fireEvent(button, event);
  }
  return steps;
};

describe(useWheelSteps, () => {
  it("steps once a notch, up or down", () => {
    expect(
      stepsOf([{ deltaY: -120 }, { deltaY: -53 }, { deltaY: 120 }]),
    ).toStrictEqual([1, 1, -1]);
  });

  it("steps once a notch at the slowest scroll speed", () => {
    expect(
      stepsOf([
        { deltaY: -30, wheelDeltaY: 120 },
        { deltaY: 30, wheelDeltaY: -120 },
      ]),
    ).toStrictEqual([1, -1]);
  });

  it("adds up a touchpad's small scrolls", () => {
    expect(stepsOf(Array(30).fill({ deltaY: 4 }))).toStrictEqual([-1, -1]);
  });

  it("starts over when the scroll turns around", () => {
    expect(stepsOf([{ deltaY: 40 }, { deltaY: -40 }])).toStrictEqual([]);
  });

  it("does nothing for a sideways scroll", () => {
    expect(stepsOf([{ deltaX: 200, deltaY: 0 }])).toStrictEqual([]);
  });
});
