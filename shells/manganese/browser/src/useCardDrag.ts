import type { PointerEvent as ReactPointerEvent, RefObject } from "react";
import { useRef, useState } from "react";

type Point = { x: number; y: number };

/** A press on the grip: where it began, and how far the card may go. */
type Drag = {
  from: Point;
  least: Point;
  most: Point;
  /** The card's offset as the press began. */
  offset: Point;
};

/**
 * Drags `card`, an absolutely positioned element, by its grip, kept inside
 * the element it is positioned in. Spread `grip` on what is dragged by, and
 * draw the card `offset` CSS pixels from where it opens.
 */
export const useCardDrag = (
  card: RefObject<HTMLElement | null>,
): {
  grip: {
    onLostPointerCapture: () => void;
    onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void;
    onPointerMove: (event: ReactPointerEvent<HTMLElement>) => void;
  };
  offset: Point;
} => {
  const [offset, setOffset] = useState<Point>({ x: 0, y: 0 });
  const drag = useRef<Drag | undefined>(undefined);

  return {
    grip: {
      // Also how a press ends: the browser lets go of the pointer on release
      // and on cancel.
      onLostPointerCapture: () => {
        drag.current = undefined;
      },
      onPointerDown: (event) => {
        const box = card.current?.getBoundingClientRect();
        const around = card.current?.offsetParent?.getBoundingClientRect();
        // A press on a button in the grip is the button's.
        const onButton =
          event.target instanceof Element &&
          event.target.closest("button") !== null;
        if (
          event.button === 0 &&
          !onButton &&
          box !== undefined &&
          around !== undefined
        ) {
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = {
            from: { x: event.clientX, y: event.clientY },
            least: {
              x: offset.x + around.left - box.left,
              y: offset.y + around.top - box.top,
            },
            most: {
              x: offset.x + around.right - box.right,
              y: offset.y + around.bottom - box.bottom,
            },
            offset,
          };
        }
      },
      onPointerMove: (event) => {
        if (drag.current !== undefined) {
          const { from, least, most, offset: began } = drag.current;
          setOffset({
            x: clamped(began.x + event.clientX - from.x, least.x, most.x),
            y: clamped(began.y + event.clientY - from.y, least.y, most.y),
          });
        }
      },
    },
    offset,
  };
};

const clamped = (value: number, least: number, most: number): number =>
  Math.max(least, Math.min(most, value));
