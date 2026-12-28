import { useRef } from "react";

/** The distance that is a step: under one notch of a wheel. */
const STEP = 50;

declare global {
  // biome-ignore lint/style/useConsistentTypeDefinitions: only an interface adds to the DOM's
  interface WheelEvent {
    /**
     * Chromium's `deltaY`, upside down and without the speed of a wheel: 120 a
     * notch. The tests' DOM leaves it out.
     */
    readonly wheelDeltaY?: number;
  }
}

/**
 * Takes the `deltaY` and `wheelDeltaY` of each event of a wheel, and calls
 * `onStep` with 1 as it turns up and -1 as it turns down: once a notch, or
 * once for every {@link STEP} a touchpad scrolls. A sideways scroll does
 * nothing.
 */
export const useWheelSteps = (onStep: (direction: -1 | 1) => void) => {
  const scrolled = useRef(0);
  return (deltaY: number, wheelDeltaY: number | undefined) => {
    // `deltaY` is less than a step a notch at a slow scroll speed.
    const distance = wheelDeltaY === undefined ? deltaY : -wheelDeltaY;
    const isTurning = Math.sign(distance) === -Math.sign(scrolled.current);
    scrolled.current = (isTurning ? 0 : scrolled.current) + distance;
    if (Math.abs(scrolled.current) >= STEP) {
      onStep(scrolled.current < 0 ? 1 : -1);
      scrolled.current = 0;
    }
  };
};
