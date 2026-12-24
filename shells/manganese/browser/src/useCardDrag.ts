import type { PointerEvent as ReactPointerEvent, RefObject } from "react";
import { useEffect, useEffectEvent, useRef, useState } from "react";

type Point = { x: number; y: number };

/** A press on the grip: where it began. */
type Drag = {
  from: Point;
  /** The card's offset as the press began. */
  offset: Point;
};

/**
 * Drags `card`, an absolutely positioned element, by its grip, kept inside
 * the element it is positioned in, also as either changes size. Spread `grip`
 * on what is dragged by, and draw the card `offset` CSS pixels from where it
 * opens.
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
  const resized = useEffectEvent((element: HTMLElement) => {
    setOffset(keptInside(element, offset, offset));
  });

  useEffect(() => {
    const element = card.current;
    if (element === null) {
      throw new Error("card drag: no card to keep inside its page");
    } else {
      const sizes = new ResizeObserver(() => {
        resized(element);
      });
      sizes.observe(element);
      if (element.offsetParent !== null) {
        sizes.observe(element.offsetParent);
      }
      return () => {
        sizes.disconnect();
      };
    }
  }, [card]);

  return {
    grip: {
      // Also how a press ends: the browser lets go of the pointer on release
      // and on cancel.
      onLostPointerCapture: () => {
        drag.current = undefined;
      },
      onPointerDown: (event) => {
        // A press on a button in the grip is the button's.
        const onButton =
          event.target instanceof Element &&
          event.target.closest("button") !== null;
        if (event.button === 0 && !onButton) {
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = {
            from: { x: event.clientX, y: event.clientY },
            offset,
          };
        }
      },
      onPointerMove: (event) => {
        if (drag.current !== undefined && card.current !== null) {
          const { from, offset: began } = drag.current;
          setOffset(
            keptInside(card.current, offset, {
              x: began.x + event.clientX - from.x,
              y: began.y + event.clientY - from.y,
            }),
          );
        }
      },
    },
    offset,
  };
};

/**
 * The offset nearest to `wanted` that keeps `card`, drawn at `offset`, inside
 * the element it is positioned in.
 */
const keptInside = (card: HTMLElement, offset: Point, wanted: Point): Point => {
  const around = card.offsetParent?.getBoundingClientRect();
  if (around === undefined) {
    // Not laid out, as in a window on another workspace.
    return wanted;
  } else {
    const box = card.getBoundingClientRect();
    return {
      x: clamped(
        wanted.x,
        offset.x + around.left - box.left,
        offset.x + around.right - box.right,
      ),
      y: clamped(
        wanted.y,
        offset.y + around.top - box.top,
        offset.y + around.bottom - box.bottom,
      ),
    };
  }
};

const clamped = (value: number, least: number, most: number): number =>
  Math.max(least, Math.min(most, value));
