import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { ColorPicker } from "@domicile-desktop/sdk-component-library/ColorPicker";
import { IconButton } from "@domicile-desktop/sdk-component-library/IconButton";
import { CaretLeftIcon } from "@phosphor-icons/react/dist/ssr/CaretLeft";
import { CaretRightIcon } from "@phosphor-icons/react/dist/ssr/CaretRight";
import type {
  KeyboardEvent,
  PointerEvent,
  ReactNode,
  RefCallback,
} from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { css, cx } from "../styled-system/css";
import type { Day, Time } from "./picker-values";
import {
  addDays,
  calendarOf,
  compareDays,
  formatDate,
  formatDateTime,
  formatMonth,
  formatTime,
  formatWeek,
  hourName,
  isTimeWithin,
  isWithin,
  mondayOf,
  parseDate,
  parseDateTime,
  parseMonth,
  parseTime,
  parseWeek,
  weekOf,
} from "./picker-values";
import type { PickerRequest } from "./usePickerRequest";

type Props = {
  /**
   * Gets the element to focus as the picker opens, then the one the keyboard
   * moves to, and `null` once the picker closes.
   */
  ref?: RefCallback<HTMLElement> | undefined;
  request: PickerRequest;
  /** Today, for the calendar; a test passes a fixed one. */
  today?: Day | undefined;
};

/** How far below its control the picker hangs, in CSS pixels. */
export const GAP = 4;

/**
 * Draws the picker a form control in the page opened, hung from the
 * control: a color, a calendar, months, times, or a `<datalist>`'s options.
 *
 * Escape or a press outside it keeps the old value. Takes no focus itself:
 * the caller focuses `ref`'s element as its own focus rules allow.
 */
export const PickerAsk = ({ ref, request, today = todayHere() }: Props) => {
  const card = useRef<HTMLDivElement>(null);
  const { anchor } = request;

  // The cells below report themselves but never `null`, since they come and go
  // as the picker turns.
  useEffect(
    () => () => {
      ref?.(null);
    },
    [ref],
  );

  const [place, setPlace] = useState({
    left: anchor.x,
    top: anchor.y + anchor.height + GAP,
  });

  // Below the control, or above it when the page has no room below; kept
  // inside the page across.
  useLayoutEffect(() => {
    const box = card.current;
    const page = box?.parentElement;
    // A page not laid out yet, as in a test, keeps the first place.
    if (
      box !== null &&
      page !== null &&
      page !== undefined &&
      page.clientWidth > 0
    ) {
      const below = anchor.y + anchor.height + GAP;
      const above = anchor.y - GAP - box.offsetHeight;
      setPlace({
        left: Math.max(
          0,
          Math.min(anchor.x, page.clientWidth - box.offsetWidth),
        ),
        top:
          below + box.offsetHeight > page.clientHeight && above >= 0
            ? above
            : below,
      });
    }
  }, [anchor.height, anchor.x, anchor.y]);

  return (
    <div
      className={layerStyles}
      onPointerDown={(event: PointerEvent) => {
        if (event.target === event.currentTarget) {
          request.cancel();
        }
      }}
    >
      {/* biome-ignore lint/a11y/noNoninteractiveElementInteractions: Escape keeps the old value wherever focus is in it, as PageModal's does */}
      <div
        aria-label={LABELS[request.kind]}
        className={cardStyles}
        onKeyDown={(event: KeyboardEvent) => {
          if (event.key === "Escape") {
            event.preventDefault();
            request.cancel();
          }
        }}
        ref={card}
        role="dialog"
        style={{ insetBlockStart: place.top, insetInlineStart: place.left }}
      >
        {bodyFor(request, ref, today)}
      </div>
    </div>
  );
};

const LABELS: Record<PickerRequest["kind"], string> = {
  color: "Pick a color",
  date: "Pick a date",
  "datetime-local": "Pick a date and time",
  list: "Suggestions",
  month: "Pick a month",
  time: "Pick a time",
  week: "Pick a week",
};

const todayHere = (): Day => {
  const now = new Date();
  return {
    day: now.getDate(),
    month: now.getMonth() + 1,
    year: now.getFullYear(),
  };
};

const bodyFor = (
  request: PickerRequest,
  ref: Props["ref"],
  today: Day,
): ReactNode => {
  switch (request.kind) {
    case "color": {
      return (
        <ColorPicker
          onCancel={request.cancel}
          onPick={request.choose}
          options={request.options}
          ref={ref}
          value={request.value}
        />
      );
    }
    case "date":
    case "week":
    case "datetime-local": {
      return <CalendarPicker focus={ref} request={request} today={today} />;
    }
    case "month": {
      return <MonthPicker focus={ref} request={request} today={today} />;
    }
    case "time": {
      return <TimePicker focus={ref} request={request} />;
    }
    case "list": {
      return <ListPicker focus={ref} request={request} />;
    }
  }
};

type PartProps = {
  focus: Props["ref"];
  request: PickerRequest;
};

/** Cancel and the answer, as a `PageModal`'s footer. */
const Footer = ({
  children,
  onCancel,
}: {
  children?: ReactNode;
  onCancel: () => void;
}) => (
  <footer className={footerStyles}>
    <Button onClick={onCancel} size="sm" variant="outline">
      Cancel
    </Button>
    {children}
  </footer>
);

// ---- Calendar -----------------------------------------------------------

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

const monthName = (year: number, month: number, style: "long" | "short") =>
  new Date(Date.UTC(year, month - 1, 1)).toLocaleString("en-US", {
    month: style,
    timeZone: "UTC",
  });

/** The day a date-like value names, for each kind with days. */
const dayOf = (request: PickerRequest, value: string): Day | undefined => {
  switch (request.kind) {
    case "week": {
      return parseWeek(value);
    }
    case "datetime-local": {
      return parseDateTime(value)?.day ?? parseDate(value.split("T")[0] ?? "");
    }
    default: {
      return parseDate(value);
    }
  }
};

const CalendarPicker = ({
  focus,
  request,
  today,
}: PartProps & { today: Day }) => {
  const picked = dayOf(request, request.value);
  const min = dayOf(request, request.min);
  const max = dayOf(request, request.max);
  const [cursor, setCursor] = useState<Day>(picked ?? today);
  const [chosen, setChosen] = useState<Day | undefined>(picked);
  const [time, setTime] = useState<Time>(
    parseDateTime(request.value)?.time ?? { hour: 12, minute: 0 },
  );
  const withTime = request.kind === "datetime-local";
  const weeks = request.kind === "week";

  // A week's limits are its Mondays, and its other days are in it.
  const isOffered = (day: Day) =>
    isWithin(weeks ? mondayOf(day) : day, min, max);

  const choose = (day: Day) => {
    if (!isOffered(day)) {
      return;
    } else if (withTime) {
      setChosen(day);
      setCursor(day);
    } else {
      request.choose(weeks ? formatWeek(day) : formatDate(day));
    }
  };

  const moveMonth = (by: number, button: HTMLButtonElement) => {
    byButton.current = true;
    focus?.(button);
    const first = { day: 1, month: cursor.month, year: cursor.year };
    const target = addDays(first, by > 0 ? 31 : -1);
    setCursor({
      day: Math.min(cursor.day, 28),
      month: target.month,
      year: target.year,
    });
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const moves: Record<string, number> = {
      ArrowDown: 7,
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
    };
    const move = moves[event.key];
    if (move !== undefined) {
      event.preventDefault();
      moved.current = true;
      byButton.current = false;
      setCursor(addDays(cursor, move));
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      choose(cursor);
    }
  };

  // Focus follows the cursor once the keys or the arrows move it, as in a
  // grid. The caller places the first focus.
  const cursorCell = useRef<HTMLButtonElement | null>(null);
  const moved = useRef(false);
  // Whether a header button turned the month last: the keyboard stays on it.
  const byButton = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs as the cursor moves, which the focused cell follows
  useLayoutEffect(() => {
    if (moved.current && !byButton.current) {
      cursorCell.current?.focus({ preventScroll: true });
    }
  }, [cursor]);

  return (
    <div className={columnStyles}>
      <header className={monthHeaderStyles}>
        <IconButton
          label="Previous month"
          onClick={(event) => {
            moveMonth(-1, event.currentTarget);
          }}
          size="sm"
        >
          <CaretLeftIcon aria-hidden size={12} weight="bold" />
        </IconButton>
        <h2 aria-live="polite" className={monthTitleStyles}>
          {monthName(cursor.year, cursor.month, "long")} {cursor.year}
        </h2>
        <IconButton
          label="Next month"
          onClick={(event) => {
            moveMonth(1, event.currentTarget);
          }}
          size="sm"
        >
          <CaretRightIcon aria-hidden size={12} weight="bold" />
        </IconButton>
      </header>
      <table className={gridStyles}>
        <thead>
          <tr>
            {weeks && <th className={weekdayStyles}>Wk</th>}
            {WEEKDAYS.map((weekday) => (
              <th className={weekdayStyles} key={weekday}>
                {weekday}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {calendarOf(cursor.year, cursor.month).map((week) => {
            const monday = week[1] ?? week[0];
            const chosenWeek =
              weeks &&
              chosen !== undefined &&
              monday !== undefined &&
              formatWeek(monday) === formatWeek(chosen);
            return (
              <tr
                className={chosenWeek ? chosenWeekStyles : undefined}
                key={formatDate(week[0] as Day)}
              >
                {weeks && monday !== undefined && (
                  <td className={weekNumberStyles}>{weekOf(monday).week}</td>
                )}
                {week.map((day) => {
                  const atCursor = compareDays(day, cursor) === 0;
                  const isChosen =
                    !weeks &&
                    chosen !== undefined &&
                    compareDays(day, chosen) === 0;
                  const inWeek =
                    weeks &&
                    chosen !== undefined &&
                    formatWeek(day) === formatWeek(chosen);
                  return (
                    <td key={formatDate(day)}>
                      <button
                        aria-current={
                          compareDays(day, today) === 0 ? "date" : undefined
                        }
                        // Not `disabled`, which takes no focus and would stop
                        // the arrow keys at the limits.
                        aria-disabled={!isOffered(day)}
                        aria-label={`${monthName(day.year, day.month, "long")} ${day.day}, ${day.year}`}
                        aria-pressed={isChosen || inWeek}
                        className={dayStyles}
                        data-chosen={isChosen ? "" : undefined}
                        data-outside={
                          day.month === cursor.month ? undefined : ""
                        }
                        onClick={() => {
                          if (isOffered(day)) {
                            byButton.current = false;
                            setCursor(day);
                            choose(day);
                          }
                        }}
                        onKeyDown={onKeyDown}
                        ref={(cell) => {
                          if (atCursor && cell !== null) {
                            cursorCell.current = cell;
                            if (!byButton.current) {
                              focus?.(cell);
                            }
                          }
                        }}
                        tabIndex={atCursor ? 0 : -1}
                        type="button"
                      >
                        {day.day}
                      </button>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      {withTime ? (
        <>
          <TimeColumns onChange={setTime} step={request.step} time={time} />
          <Footer onCancel={request.cancel}>
            <Button
              disabled={chosen === undefined}
              onClick={() => {
                if (chosen !== undefined) {
                  request.choose(formatDateTime(chosen, time));
                }
              }}
              size="sm"
              variant="accent"
            >
              Done
            </Button>
          </Footer>
        </>
      ) : (
        <Footer onCancel={request.cancel}>
          <Button
            disabled={!isOffered(today)}
            onClick={() => {
              choose(today);
            }}
            size="sm"
            variant="outline"
          >
            {weeks ? "This week" : "Today"}
          </Button>
        </Footer>
      )}
    </div>
  );
};

// ---- Month --------------------------------------------------------------

/**
 * The month to open at: `wanted`, or the nearest inside the limits, since a
 * disabled month takes no focus.
 */
const startMonth = (
  wanted: Day,
  min: Day | undefined,
  max: Day | undefined,
): Day => {
  if (min !== undefined && compareDays(wanted, min) < 0) {
    return min;
  } else if (max !== undefined && compareDays(wanted, max) > 0) {
    return max;
  } else {
    return wanted;
  }
};

const MonthPicker = ({ focus, request, today }: PartProps & { today: Day }) => {
  const picked = parseMonth(request.value);
  const min = parseMonth(request.min);
  const max = parseMonth(request.max);
  const start = startMonth(picked ?? { ...today, day: 1 }, min, max);
  const [year, setYear] = useState(start.year);
  const turnYear = (by: number, button: HTMLButtonElement) => {
    focus?.(button);
    setYear(year + by);
  };
  // Only the first focus: the year's buttons keep the keyboard as they turn it.
  const opened = useRef(false);
  return (
    <div className={columnStyles}>
      <header className={monthHeaderStyles}>
        <IconButton
          label="Previous year"
          onClick={(event) => {
            turnYear(-1, event.currentTarget);
          }}
          size="sm"
        >
          <CaretLeftIcon aria-hidden size={12} weight="bold" />
        </IconButton>
        <h2 aria-live="polite" className={monthTitleStyles}>
          {year}
        </h2>
        <IconButton
          label="Next year"
          onClick={(event) => {
            turnYear(1, event.currentTarget);
          }}
          size="sm"
        >
          <CaretRightIcon aria-hidden size={12} weight="bold" />
        </IconButton>
      </header>
      <div className={monthsStyles}>
        {Array.from({ length: 12 }, (_, index) => {
          const month = { day: 1, month: index + 1, year };
          const isChosen =
            picked !== undefined && compareDays(month, picked) === 0;
          const atStart = compareDays(month, start) === 0;
          return (
            <button
              aria-pressed={isChosen}
              className={dayStyles}
              data-chosen={isChosen ? "" : undefined}
              disabled={!isWithin(month, min, max)}
              key={index}
              onClick={() => {
                request.choose(formatMonth(month));
              }}
              ref={(cell) => {
                if (atStart && cell !== null && !opened.current) {
                  opened.current = true;
                  focus?.(cell);
                }
              }}
              type="button"
            >
              {monthName(year, index + 1, "short")}
            </button>
          );
        })}
      </div>
      <Footer onCancel={request.cancel} />
    </div>
  );
};

// ---- Time ---------------------------------------------------------------

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

/** The minutes a `step` in seconds allows, every minute when unset. */
const minutesFor = (step: string): number[] => {
  const seconds = Number(step);
  const every =
    Number.isFinite(seconds) && seconds >= 60 && seconds % 60 === 0
      ? Math.min(60, seconds / 60)
      : 1;
  return Array.from(
    { length: Math.ceil(60 / every) },
    (_, index) => index * every,
  );
};

const TimeColumns = ({
  focus,
  isOffered = () => true,
  onChange,
  step,
  time,
}: {
  focus?: Props["ref"];
  /** Whether a time is inside the limits; all are when unset. */
  isOffered?: (time: Time) => boolean;
  onChange: (time: Time) => void;
  step: string;
  time: Time;
}) => (
  <div className={timeStyles}>
    <TimeColumn
      focus={focus}
      isOffered={(hour) =>
        minutesFor(step).some((minute) => isOffered({ hour, minute }))
      }
      label="Hour"
      name={hourName}
      onPick={(hour) => {
        onChange({ ...time, hour });
      }}
      value={time.hour}
      values={HOURS}
    />
    <TimeColumn
      isOffered={(minute) => isOffered({ ...time, minute })}
      label="Minute"
      name={minuteName}
      onPick={(minute) => {
        onChange({ ...time, minute });
      }}
      value={time.minute}
      values={minutesFor(step)}
    />
  </div>
);

const minuteName = (minute: number) => String(minute).padStart(2, "0");

const TimeColumn = ({
  focus,
  isOffered,
  label,
  name,
  onPick,
  value,
  values,
}: {
  focus?: Props["ref"] | undefined;
  isOffered: (value: number) => boolean;
  label: string;
  name: (value: number) => string;
  onPick: (value: number) => void;
  value: number;
  values: number[];
}) => (
  <div aria-label={label} className={timeColumnStyles} role="listbox">
    {values.map((entry, index) => (
      <button
        // Not `disabled`, as for a day.
        aria-disabled={!isOffered(entry)}
        aria-selected={entry === value}
        className={dayStyles}
        data-chosen={entry === value ? "" : undefined}
        key={entry}
        onClick={() => {
          if (isOffered(entry)) {
            onPick(entry);
          }
        }}
        onKeyDown={(event: KeyboardEvent<HTMLButtonElement>) => {
          const last = values.length - 1;
          const moves: Record<string, number> = {
            ArrowDown: Math.min(index + 1, last),
            ArrowUp: Math.max(index - 1, 0),
            End: last,
            Home: 0,
          };
          const to = moves[event.key];
          const picked = to === undefined ? undefined : values[to];
          if (to !== undefined && picked !== undefined) {
            event.preventDefault();
            onPick(picked);
            const cell = event.currentTarget.parentElement?.children[to];
            if (cell instanceof HTMLElement) {
              cell.focus({ preventScroll: true });
            }
          }
        }}
        ref={(cell) => {
          if (entry === value && cell !== null) {
            cell.scrollIntoView?.({ block: "center" });
            focus?.(cell);
          }
        }}
        role="option"
        // One Tab stop: the picked time, or the first when `step` skips it.
        tabIndex={
          entry === value || (index === 0 && !values.includes(value)) ? 0 : -1
        }
        type="button"
      >
        {name(entry)}
      </button>
    ))}
  </div>
);

const TimePicker = ({ focus, request }: PartProps) => {
  const [time, setTime] = useState<Time>(
    parseTime(request.value) ?? { hour: 12, minute: 0 },
  );
  const min = parseTime(request.min);
  const max = parseTime(request.max);
  const isOffered = (wanted: Time) => isTimeWithin(wanted, min, max);
  return (
    <div className={columnStyles}>
      <TimeColumns
        focus={focus}
        isOffered={isOffered}
        onChange={setTime}
        step={request.step}
        time={time}
      />
      <Footer onCancel={request.cancel}>
        <Button
          disabled={!isOffered(time)}
          onClick={() => {
            request.choose(formatTime(time));
          }}
          size="sm"
          variant="accent"
        >
          Done
        </Button>
      </Footer>
    </div>
  );
};

// ---- List ---------------------------------------------------------------

/**
 * The options that hold what was typed, or all of them when none do, as
 * Chrome narrows a `<datalist>`.
 */
export const matchingOptions = (request: PickerRequest) => {
  const typed = request.value.trim().toLowerCase();
  const matching = request.options.filter(
    (option) =>
      option.value.toLowerCase().includes(typed) ||
      option.label.toLowerCase().includes(typed),
  );
  return matching.length > 0 ? matching : request.options;
};

const ListPicker = ({ focus, request }: PartProps) => {
  const options = matchingOptions(request);
  return (
    <div aria-label="Suggestions" className={listStyles} role="listbox">
      {options.map((option, index) => (
        <button
          aria-selected={false}
          className={optionStyles}
          key={option.value}
          onClick={() => {
            request.choose(option.value);
          }}
          onKeyDown={(event: KeyboardEvent<HTMLButtonElement>) => {
            const siblings: Record<string, Element | null> = {
              ArrowDown: event.currentTarget.nextElementSibling,
              ArrowUp: event.currentTarget.previousElementSibling,
            };
            const sibling = siblings[event.key];
            if (sibling instanceof HTMLElement) {
              event.preventDefault();
              sibling.focus();
            }
          }}
          ref={index === 0 ? focus : undefined}
          role="option"
          type="button"
        >
          <span>{option.value}</span>
          {option.label !== "" && (
            <span className={optionLabelStyles}>{option.label}</span>
          )}
        </button>
      ))}
    </div>
  );
};

// ---- Styles -------------------------------------------------------------

// Over the whole page, so a press outside the picker reaches it.
const layerStyles = css({ inset: 0, position: "absolute" });

// As the library's `Popover`.
const cardStyles = css({
  _starting: { opacity: 0, transform: "translateY({spacing.1})" },
  backgroundColor: "card",
  border: "1px solid {colors.border}",
  borderRadius: "md",
  boxShadow: "lifted",
  color: "foreground",
  fontSize: "sm",
  maxInlineSize: "calc(100% - {spacing.2})",
  opacity: 1,
  outlineStyle: "none",
  padding: 3,
  position: "absolute",
  transform: "translateY(0)",
  transition:
    "opacity {durations.fast} {easings.out}, transform {durations.fast} {easings.out}",
});

const columnStyles = css({
  display: "flex",
  flexDirection: "column",
  gap: 3,
});

const footerStyles = css({
  display: "flex",
  flexDirection: "row-reverse",
  gap: 2,
  justifyContent: "flex-start",
});

const monthHeaderStyles = css({
  alignItems: "center",
  display: "flex",
  justifyContent: "space-between",
});

const monthTitleStyles = css({
  fontSize: "sm",
  fontWeight: "semibold",
  margin: 0,
});

const gridStyles = css({
  borderCollapse: "collapse",
  fontVariantNumeric: "tabular-nums",
});

const weekdayStyles = css({
  color: "muted",
  fontSize: "xs",
  fontWeight: "normal",
  paddingBlockEnd: 1,
});

const weekNumberStyles = css({
  color: "muted",
  fontSize: "xs",
  paddingInlineEnd: 1,
  textAlign: "center",
});

const chosenWeekStyles = css({
  "& button": {
    backgroundColor: "accentTint",
  },
});

const dayStyles = cx(
  css({
    _disabled: { cursor: "default", opacity: "inactive" },
    _focusVisible: { outlineOffset: -2 },
    _hover: {
      backgroundColor: "fill",
    },
    "&[aria-current=date]": { fontWeight: "semibold" },
    "&[data-chosen]": {
      backgroundColor: "accent",
      color: "background",
    },
    "&[data-outside]": { color: "muted" },
    backgroundColor: "transparent",
    border: "none",
    borderRadius: "sm",
    color: "foreground",
    cursor: "pointer",
    fontSize: "sm",
    minBlockSize: 8,
    minInlineSize: 8,
    paddingInline: 1,
  }),
);

const monthsStyles = css({
  display: "grid",
  gap: 1,
  gridTemplateColumns: "repeat(3, 1fr)",
});

const timeStyles = css({
  display: "flex",
  gap: 2,
  justifyContent: "center",
});

const timeColumnStyles = css({
  display: "flex",
  flexDirection: "column",
  maxBlockSize: 48,
  // Always there, or it takes its room from the times and they scroll across.
  overflowY: "scroll",
  paddingInline: 1,
});

const listStyles = css({
  display: "flex",
  flexDirection: "column",
  marginBlock: -1,
  marginInline: -2,
  maxBlockSize: 72,
  minInlineSize: 48,
  overflowY: "auto",
});

const optionStyles = css({
  _focusVisible: {
    backgroundColor: "accentTint",
    outline: "none",
  },
  _hover: {
    backgroundColor: "fill",
  },
  alignItems: "baseline",
  backgroundColor: "transparent",
  border: "none",
  borderRadius: "sm",
  color: "foreground",
  cursor: "pointer",
  display: "flex",
  fontSize: "sm",
  gap: 2,
  justifyContent: "space-between",
  paddingBlock: 1.5,
  paddingInline: 2,
  textAlign: "start",
});

const optionLabelStyles = css({ color: "muted", fontSize: "xs" });
