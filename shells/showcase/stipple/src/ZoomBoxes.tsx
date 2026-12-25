import type { Box } from "@domicile-desktop/sdk/desktop/windows";
import { useEffect } from "react";

/** A window opening from, or closing to, somewhere. */
export type Flight = { id: number; from: Box; to: Box };

/** How many outlines a flight draws, and how long it takes. */
const BOXES = 9;
export const FLIGHT_MS = 240;

/** Outlines that step from one box to another, for the eye to follow. */
export const ZoomBoxes = ({
  flight,
  onLanded,
}: {
  flight: Flight;
  onLanded: (id: number) => void;
}) => {
  const { from, id, to } = flight;
  useEffect(() => {
    const timer = setTimeout(() => {
      onLanded(id);
    }, FLIGHT_MS * 1.5);
    return () => {
      clearTimeout(timer);
    };
  }, [id, onLanded]);
  return Array.from({ length: BOXES }, (_, step) => {
    const along = (step + 1) / BOXES;
    const between = (a: number, b: number) => Math.round(a + (b - a) * along);
    return (
      <div
        className="zoom-box"
        key={step}
        style={{
          animationDelay: `${(FLIGHT_MS * step) / BOXES}ms`,
          height: between(from.height, to.height),
          left: between(from.x, to.x),
          top: between(from.y, to.y),
          width: between(from.width, to.width),
        }}
      />
    );
  });
};
