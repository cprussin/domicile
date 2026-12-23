import { useEffect, useRef, useState } from "react";

import { css } from "../styled-system/css";
import { arrowMove } from "./arrow-keys";
import type { Point } from "./boxes";
import type { Size } from "./driver";

type Props = {
  glass: Size;
  /** Where it starts, in millimeters. */
  start: Point;
  onPick: (point: Point) => void;
};

/** A cross over the glass that picks a spot from the keyboard. */
export const SpotPicker = ({ glass, onPick, start }: Props) => {
  const cross = useRef<HTMLButtonElement>(null);
  const [at, setAt] = useState(start);
  useEffect(() => {
    cross.current?.focus();
  }, []);
  return (
    <button
      aria-description="Arrow keys move it, and with Shift they go further. Enter picks the color under it."
      aria-label="Spot to pick"
      className={crossStyles}
      onClick={() => {
        onPick(at);
      }}
      onKeyDown={(event) => {
        const by = arrowMove(event);
        if (by !== undefined) {
          event.preventDefault();
          setAt(({ x, y }) => ({
            x: Math.min(glass.width, Math.max(0, x + by.x)),
            y: Math.min(glass.height, Math.max(0, y + by.y)),
          }));
        }
      }}
      ref={cross}
      style={{
        insetBlockStart: `${String((at.y / glass.height) * 100)}%`,
        insetInlineStart: `${String((at.x / glass.width) * 100)}%`,
      }}
      type="button"
    />
  );
};

// Only for the keyboard: the mouse clicks the glass under it.
const crossStyles = css({
  _focusVisible: { opacity: 1 },
  backgroundColor: "transparent",
  blockSize: 5,
  border: "{spacing.0.5} solid {colors.accent}",
  borderRadius: "full",
  boxShadow: "0 0 0 1px white, inset 0 0 0 1px white",
  inlineSize: 5,
  opacity: 0,
  outline: "none",
  padding: 0,
  pointerEvents: "none",
  position: "absolute",
  transform: "translate(-50%, -50%)",
});
