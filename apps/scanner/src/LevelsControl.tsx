import { Button } from "@domicile-desktop/sdk-component-library/Button";
import type { KeyboardEvent, PointerEvent } from "react";
import { useRef, useState } from "react";

import { css, cva } from "../styled-system/css";
import { flex, stack } from "../styled-system/patterns";
import { Figure } from "./Figure";
import { Segments } from "./Segments";
import type { Histogram } from "./scanner-service";
import type { Channel, Levels, Settings } from "./settings";
import type { Tone } from "./tone-picker";
import { gammaFor, middleFor } from "./tone-picker";

type Props = {
  levels: Settings["levels"];
  onChange: (levels: Settings["levels"]) => void;
  /** The selected page's colors, once previewed. */
  histogram: Histogram | undefined;
  /** What the next click on the preview makes black, gray or white. */
  picking: Picking | undefined;
  onPicking: (picking: Picking | undefined) => void;
};

export type Picking = { channel: Channel; tone: Tone };

const CHANNELS: readonly { id: Channel; label: string }[] = [
  { id: "all", label: "All" },
  { id: "red", label: "Red" },
  { id: "green", label: "Green" },
  { id: "blue", label: "Blue" },
];

const TONES: readonly { id: Tone; label: string }[] = [
  { id: "black", label: "Black" },
  { id: "gray", label: "Gray" },
  { id: "white", label: "White" },
];

const HANDLES = ["black", "middle", "white"] as const;
type Handle = (typeof HANDLES)[number];

const HANDLE_NAMES: Record<Handle, string> = {
  black: "Black point",
  middle: "Midtones",
  white: "White point",
};

/** The last of the 256 values a color has. */
const LAST = 255;

/** How close black and white can come. */
const LEAST_APART = 8 / LAST;

/**
 * The page's histogram with its black, middle and white points to drag, for
 * all colors or one.
 */
export const LevelsControl = ({
  histogram,
  levels,
  onChange,
  onPicking,
  picking,
}: Props) => {
  const [channel, setChannel] = useState<Channel>("all");
  const graph = useRef<HTMLDivElement>(null);
  const own = levels[channel];
  const middle = own.black + (own.white - own.black) * middleFor(own.gamma);
  const at: Record<Handle, number> = {
    black: own.black,
    middle,
    white: own.white,
  };
  const set = (next: Levels) => {
    onChange({ ...levels, [channel]: next });
  };
  const move = (handle: Handle, value: number) => {
    set(movedTo(own, handle, value));
  };
  const drag = (event: PointerEvent, handle: Handle) => {
    const bounds = graph.current?.getBoundingClientRect();
    if (
      bounds !== undefined &&
      event.currentTarget.hasPointerCapture(event.pointerId)
    ) {
      move(handle, (event.clientX - bounds.left) / bounds.width);
    }
  };
  const nudge = (event: KeyboardEvent, handle: Handle) => {
    const step = STEPS[event.key];
    if (step !== undefined) {
      event.preventDefault();
      move(handle, at[handle] + step / LAST);
    }
  };
  return (
    <div className={rootStyles}>
      <Segments
        choices={CHANNELS}
        label="Channel"
        onChange={(id) => {
          const picked = CHANNELS.find((choice) => choice.id === id);
          if (picked !== undefined) {
            setChannel(picked.id);
          }
        }}
        value={channel}
      />
      <div className={graphStyles} ref={graph}>
        <svg
          aria-hidden
          className={curveStyles}
          preserveAspectRatio="none"
          viewBox={`0 0 ${String(LAST)} 60`}
        >
          {histogram !== undefined &&
            COLORS.filter(
              (color) => channel === "all" || channel === color,
            ).map((color) => (
              <path
                className={inkStyles({ color, over: channel === "all" })}
                d={outline(histogram[color])}
                key={color}
              />
            ))}
        </svg>
        {HANDLES.map((handle) => (
          <span
            aria-label={HANDLE_NAMES[handle]}
            aria-valuemax={LAST}
            aria-valuemin={0}
            aria-valuenow={Math.round(at[handle] * LAST)}
            className={handleStyles}
            key={handle}
            onKeyDown={(event) => {
              nudge(event, handle);
            }}
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              drag(event, handle);
            }}
            role="slider"
            style={{ insetInlineStart: `${String(at[handle] * 100)}%` }}
            tabIndex={0}
          >
            <span className={lineStyles} />
            <span className={knobStyles({ handle })} />
          </span>
        ))}
      </div>
      <div className={figuresStyles}>
        <Figure
          label="Black point, number"
          max={LAST}
          min={0}
          onChange={(value) => {
            move("black", value / LAST);
          }}
          value={Math.round(own.black * LAST)}
        />
        <span className={gammaStyles}>
          Gamma
          <Figure
            label="Gamma"
            max={5}
            min={0.2}
            onChange={(gamma) => {
              set({ ...own, gamma });
            }}
            value={Math.round(own.gamma * 100) / 100}
          />
        </span>
        <Figure
          label="White point, number"
          max={LAST}
          min={0}
          onChange={(value) => {
            move("white", value / LAST);
          }}
          value={Math.round(own.white * LAST)}
        />
      </div>
      <div className={pickStyles}>
        <span className={pickLabelStyles}>
          {picking === undefined ? "Pick" : "Click the page"}
        </span>
        {TONES.map(({ id, label }) => (
          <Button
            aria-pressed={picking?.tone === id}
            disabled={histogram === undefined}
            key={id}
            label={`Pick ${label.toLowerCase()} from the page`}
            onClick={() => {
              onPicking(
                picking?.tone === id ? undefined : { channel, tone: id },
              );
            }}
            size="xs"
            variant={picking?.tone === id ? "accent" : "ghost"}
          >
            {label}
          </Button>
        ))}
      </div>
    </div>
  );
};

/** `levels` with one handle at `value`, from 0 to 1. */
const movedTo = (levels: Levels, handle: Handle, value: number): Levels => {
  const { black, white } = levels;
  switch (handle) {
    case "black": {
      return {
        ...levels,
        black: Math.max(0, Math.min(white - LEAST_APART, value)),
      };
    }
    case "white": {
      return {
        ...levels,
        white: Math.min(1, Math.max(black + LEAST_APART, value)),
      };
    }
    case "middle": {
      return {
        ...levels,
        gamma: gammaFor((value - black) / (white - black), 0.5),
      };
    }
  }
};

/**
 * One color's bars as a filled outline. A page's paper would dwarf the rest,
 * so heights go by square root, and the tallest few are cut off.
 */
const outline = (bins: readonly number[]): string => {
  const top = Math.max(1, bins.toSorted((a, b) => b - a)[5] ?? 0);
  const points = bins.map((count, value) => {
    const share = Math.min(1, Math.sqrt(count / top));
    return `L${String(value)} ${(60 - share * 58).toFixed(1)}`;
  });
  return `M0 60 ${points.join(" ")} L${String(LAST)} 60Z`;
};

const COLORS = ["red", "green", "blue"] as const;

const STEPS: Readonly<Record<string, number>> = {
  ArrowDown: -1,
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: 1,
  PageDown: -10,
  PageUp: 10,
};

const rootStyles = stack({ gap: 2, inlineSize: "100%" });

const graphStyles = css({
  marginBlockEnd: 1,
  paddingBlockEnd: 4,
  position: "relative",
  touchAction: "none",
});

const curveStyles = css({
  backgroundColor: "fillSubtle",
  blockSize: 18,
  borderRadius: "sm",
  display: "block",
  inlineSize: "100%",
});

const inkStyles = cva({
  variants: {
    color: {
      blue: { fill: "dodgerblue" },
      green: { fill: "limegreen" },
      red: { fill: "tomato" },
    },
    over: {
      false: { opacity: 0.75 },
      true: { opacity: 0.45 },
    },
  },
});

const handleStyles = css({
  _focusVisible: { outline: "{spacing.0.5} solid {colors.accent}" },
  alignItems: "center",
  blockSize: "100%",
  borderRadius: "sm",
  cursor: "ew-resize",
  display: "flex",
  flexDirection: "column",
  inlineSize: 5,
  insetBlockStart: 0,
  marginInlineStart: -2.5,
  position: "absolute",
});

const lineStyles = css({
  backgroundColor: "foreground",
  flexGrow: 1,
  inlineSize: "1px",
  opacity: 0.55,
});

const knobStyles = cva({
  base: {
    blockSize: 3,
    border: "{spacing.0.5} solid {colors.foreground}",
    borderRadius: "full",
    inlineSize: 3,
    outline: "1px solid {colors.raised}",
  },
  variants: {
    handle: {
      black: { backgroundColor: "black" },
      middle: { backgroundColor: "gray" },
      white: { backgroundColor: "white" },
    },
  },
});

const figuresStyles = flex({ justify: "space-between" });

const gammaStyles = flex({ align: "center", color: "muted", fontSize: "ui" });

const pickStyles = flex({ align: "center", gap: 1 });

const pickLabelStyles = css({
  color: "muted",
  flexGrow: 1,
  fontSize: "ui",
});
