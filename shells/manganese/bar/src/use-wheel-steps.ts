import type { WheelEvent } from "react";
import { useRef } from "react";

/** The {@link distanceOf} that is a step: under one notch of a wheel. */
const STEP = 50;

/**
 * How far `event` scrolls down: 120 a notch, however slow the desktop's scroll
 * speed, or a touchpad's pixels. Chromium's `wheelDeltaY`, which the DOM types
 * leave out, is `deltaY` upside down and without the speed of a wheel.
 */
const distanceOf = ({ deltaY, nativeEvent }: WheelEvent) =>
  "wheelDeltaY" in nativeEvent && typeof nativeEvent.wheelDeltaY === "number"
    ? -nativeEvent.wheelDeltaY
    : deltaY;

/**
 * Takes each event of a wheel, and calls `onStep` with 1 as it turns up and
 * -1 as it turns down: once a notch, or once for every {@link STEP} a touchpad
 * scrolls. A sideways scroll does nothing.
 */
export const useWheelSteps = (onStep: (direction: -1 | 1) => void) => {
  const scrolled = useRef(0);
  return (event: WheelEvent) => {
    const distance = distanceOf(event);
    const isTurning = Math.sign(distance) === -Math.sign(scrolled.current);
    scrolled.current = (isTurning ? 0 : scrolled.current) + distance;
    if (Math.abs(scrolled.current) >= STEP) {
      onStep(scrolled.current < 0 ? 1 : -1);
      scrolled.current = 0;
    }
  };
};
