import { IconButton } from "@domicile-desktop/sdk-component-library/IconButton";
import { CaretLeftIcon } from "@phosphor-icons/react/dist/ssr/CaretLeft";
import { CaretRightIcon } from "@phosphor-icons/react/dist/ssr/CaretRight";
import type { CSSProperties } from "react";
import { useEffect, useRef, useState } from "react";

import { css } from "../styled-system/css";
import { grid, hstack, stack } from "../styled-system/patterns";
import {
  daysInMonth,
  longDate,
  monthLabel,
  shiftDay,
  shiftMonth,
  startOfMonth,
  weekdays,
} from "./day";

type Props = {
  onPick: (day: number) => void;
  picked: number | undefined;
  /** Local midnight today, the last day it offers. */
  today: number;
  /** The days known to have visits, which stand out. */
  visited: ReadonlySet<number>;
};

/**
 * A month of days to pick from. One day takes focus: the arrow keys move it by
 * a day or a week, into other months too.
 */
export const Calendar = ({ onPick, picked, today, visited }: Props) => {
  const [chosen, setCursor] = useState(picked ?? today);
  const cursor = Math.min(chosen, today);
  const days = useRef<HTMLDivElement>(null);
  // Whether a key moved the cursor, so focus follows it once it is drawn.
  const moved = useRef(false);
  useEffect(() => {
    if (moved.current) {
      moved.current = false;
      days.current
        ?.querySelector<HTMLButtonElement>(`[data-day="${cursor}"]`)
        ?.focus();
    }
  }, [cursor]);
  const month = startOfMonth(cursor);
  return (
    <div className={rootStyles}>
      <div className={headStyles}>
        <span aria-live="polite" className={monthStyles}>
          {monthLabel(month)}
        </span>
        <IconButton
          label="Earlier month"
          onClick={() => {
            setCursor(shiftMonth(month, -1));
          }}
        >
          <CaretLeftIcon size={14} />
        </IconButton>
        <IconButton
          disabled={month === startOfMonth(today)}
          // The press that reaches this month keeps its focus.
          focusableWhenDisabled
          label="Later month"
          onClick={() => {
            setCursor(shiftMonth(month, 1));
          }}
        >
          <CaretRightIcon size={14} />
        </IconButton>
      </div>
      <div className={gridStyles} ref={days}>
        {weekdays().map(({ long, narrow }) => (
          <span aria-hidden className={weekdayStyles} key={long}>
            {narrow}
          </span>
        ))}
        {daysInMonth(month).map((day, index) => (
          <button
            aria-current={day === today ? "date" : undefined}
            aria-label={`${longDate(day)}${visited.has(day) ? ", visited" : ""}`}
            aria-pressed={day === picked}
            className={dayStyles}
            data-day={day}
            data-visited={visited.has(day) ? "" : undefined}
            disabled={day > today}
            key={day}
            onClick={() => {
              setCursor(day);
              onPick(day);
            }}
            onKeyDown={(event) => {
              const step = STEPS.get(event.key);
              if (step !== undefined) {
                event.preventDefault();
                const next = Math.min(shiftDay(day, step), today);
                moved.current = next !== cursor;
                setCursor(next);
              }
            }}
            // Not a token: the weekday the month starts on.
            style={
              index === 0
                ? ({ "--column": new Date(day).getDay() + 1 } as CSSProperties)
                : undefined
            }
            tabIndex={day === cursor ? 0 : -1}
            type="button"
          >
            {index + 1}
          </button>
        ))}
      </div>
    </div>
  );
};

/** How many days each key moves by. */
const STEPS: ReadonlyMap<string, number> = new Map([
  ["ArrowDown", 7],
  ["ArrowLeft", -1],
  ["ArrowRight", 1],
  ["ArrowUp", -7],
]);

const rootStyles = stack({ gap: 1 });

const headStyles = hstack({ gap: 0, paddingInlineStart: 2.5 });

const monthStyles = css({
  color: "foreground",
  flexGrow: 1,
  fontSize: "ui",
  fontWeight: "medium",
});

const gridStyles = grid({
  columns: 7,
  fontSize: "xs",
  fontVariantNumeric: "tabular-nums",
  gap: 0,
  textAlign: "center",
});

const weekdayStyles = css({ color: "muted", paddingBlock: 1 });

const dayStyles = css({
  _disabled: { cursor: "default", opacity: 0.4 },
  _focusVisible: {
    outline: "{spacing.0.5} solid {colors.accent}",
    outlineOffset: -0.5,
  },
  "&:enabled:not([aria-pressed=true]):hover": { backgroundColor: "fillHover" },
  "&[aria-current=date]": { color: "accent", fontWeight: "semibold" },
  "&[aria-pressed=true]": {
    backgroundColor: "accent",
    color: "background",
    fontWeight: "semibold",
  },
  "&[data-visited]:not([aria-pressed=true], [aria-current=date])": {
    color: "foreground",
    fontWeight: "medium",
  },
  backgroundColor: "transparent",
  blockSize: 7,
  borderRadius: "md",
  borderStyle: "none",
  color: "muted",
  cursor: "pointer",
  font: "inherit",
  gridColumnStart: "var(--column, auto)",
  padding: 0,
});
