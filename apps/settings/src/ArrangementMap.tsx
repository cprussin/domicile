import type { PointerEvent } from "react";
import { useId, useState } from "react";

import { css } from "../styled-system/css";
import { stack } from "../styled-system/patterns";
import type { Box, Direction } from "./arrangement";
import { dropped, stepped } from "./arrangement";

type Props = {
  boxes: readonly Box[];
  disabled: boolean;
  /** Names the map. */
  label: string;
  /** What each box is called, in the same order. */
  names: readonly string[];
  /** Takes every box once one has moved. */
  onArrange: (boxes: readonly Box[]) => void;
};

type Drag = {
  /** Where the box is now. */
  at: { x: number; y: number };
  index: number;
  /** Logical pixels per pixel on the screen. */
  perPixel: number;
  /** Where the pointer was when `at` was the box's own place. */
  pointer: { x: number; y: number };
};

/** The map's height over its width. */
const HEIGHT_PER_WIDTH = 0.42;

/** The room around the monitors, as a share of theirs. */
const ROOM = 1.25;

const DIRECTIONS: ReadonlyMap<string, Direction> = new Map([
  ["ArrowDown", "down"],
  ["ArrowLeft", "left"],
  ["ArrowRight", "right"],
  ["ArrowUp", "up"],
]);

/**
 * A profile's monitors as they sit on the desktop, to drag into place or move
 * with the arrow keys.
 */
export const ArrangementMap = ({
  boxes,
  disabled,
  label,
  names,
  onArrange,
}: Props) => {
  const [drag, setDrag] = useState<Drag | undefined>(undefined);
  const hintId = useId();
  const view = viewOf(boxes);
  const start = (event: PointerEvent<HTMLButtonElement>, index: number) => {
    const box = boxes[index];
    const map = event.currentTarget.parentElement;
    if (box !== undefined && map !== null && event.button === 0) {
      event.currentTarget.setPointerCapture(event.pointerId);
      setDrag({
        at: { x: box.x, y: box.y },
        index,
        perPixel: view.width / map.getBoundingClientRect().width,
        pointer: { x: event.clientX, y: event.clientY },
      });
    }
  };
  const follow = ({ clientX, clientY }: PointerEvent) => {
    if (drag !== undefined) {
      setDrag({
        ...drag,
        at: {
          x: drag.at.x + (clientX - drag.pointer.x) * drag.perPixel,
          y: drag.at.y + (clientY - drag.pointer.y) * drag.perPixel,
        },
        pointer: { x: clientX, y: clientY },
      });
    }
  };
  const drop = () => {
    const box = drag === undefined ? undefined : boxes[drag.index];
    if (
      drag !== undefined &&
      box !== undefined &&
      (drag.at.x !== box.x || drag.at.y !== box.y)
    ) {
      onArrange(dropped(boxes, drag.index, drag.at));
    }
    setDrag(undefined);
  };
  return (
    <div className={arrangementStyles}>
      <div
        aria-describedby={hintId}
        aria-label={label}
        className={mapStyles}
        role="group"
      >
        {boxes.map((box, index) => {
          const held = drag?.index === index ? drag.at : undefined;
          const { x, y } = held ?? box;
          return (
            <button
              className={monitorStyles}
              data-held={held === undefined ? undefined : ""}
              disabled={disabled}
              key={`${String(index)}-${names[index] ?? ""}`}
              onKeyDown={(event) => {
                const direction = DIRECTIONS.get(event.key);
                if (direction !== undefined) {
                  event.preventDefault();
                  onArrange(stepped(boxes, index, direction));
                }
              }}
              onPointerCancel={() => {
                setDrag(undefined);
              }}
              onPointerDown={(event) => {
                start(event, index);
              }}
              onPointerMove={follow}
              onPointerUp={drop}
              style={{
                blockSize: share(box.height, view.height),
                inlineSize: share(box.width, view.width),
                left: share(x - view.x, view.width),
                top: share(y - view.y, view.height),
              }}
              type="button"
            >
              <span className={nameStyles}>{names[index]}</span>
            </button>
          );
        })}
      </div>
      <p className={hintStyles} id={hintId}>
        Drag a monitor to where it sits on your desk, or move it with the arrow
        keys.
      </p>
    </div>
  );
};

/** The part of the desktop the map shows: `boxes` with room around them. */
const viewOf = (boxes: readonly Box[]): Box => {
  const left = Math.min(...boxes.map(({ x }) => x));
  const top = Math.min(...boxes.map(({ y }) => y));
  const across = Math.max(...boxes.map(({ width, x }) => x + width)) - left;
  const down = Math.max(...boxes.map(({ height, y }) => y + height)) - top;
  const width = Math.max(across, down / HEIGHT_PER_WIDTH) * ROOM;
  const height = width * HEIGHT_PER_WIDTH;
  return {
    height,
    width,
    x: left - (width - across) / 2,
    y: top - (height - down) / 2,
  };
};

const share = (part: number, whole: number): string =>
  `${String((part / whole) * 100)}%`;

const arrangementStyles = stack({ gap: 2.5 });

// Physical `left` and `top` below: the desktop's own axes, in any language.
const mapStyles = css({
  aspectRatio: "1 / 0.42",
  backgroundColor: "page",
  borderRadius: "lg",
  overflow: "hidden",
  position: "relative",
});

const monitorStyles = css({
  _disabled: { cursor: "default" },
  _focusVisible: { outlineColor: "accent" },
  "&[data-held]": { cursor: "grabbing", transition: "none", zIndex: 1 },
  alignItems: "center",
  backgroundColor: "raised",
  border: "1px solid {colors.border}",
  borderRadius: "md",
  color: "foreground",
  cursor: "grab",
  display: "flex",
  justifyContent: "center",
  outline: "2px solid transparent",
  outlineOffset: 0.5,
  overflow: "hidden",
  padding: 1,
  position: "absolute",
  touchAction: "none",
  // main-thread animation: a dropped monitor eases into place once.
  transition:
    "left {durations.normal} {easings.out}, top {durations.normal} {easings.out}",
});

const nameStyles = css({
  fontSize: "xs",
  fontWeight: "medium",
  overflow: "hidden",
  overflowWrap: "anywhere",
  textAlign: "center",
});

const hintStyles = css({ color: "muted", fontSize: "xs", margin: 0 });
