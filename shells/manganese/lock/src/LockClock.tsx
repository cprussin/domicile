import type { ClockOptions } from "@domicile-desktop/manganese-bar-module-clock/clock-options";
import { ClockOptionsContext } from "@domicile-desktop/manganese-bar-module-clock/clock-options";
import type { wallClock } from "@domicile-desktop/manganese-bar-module-clock/useNow";
import {
  MINUTE_MS,
  useNow,
} from "@domicile-desktop/manganese-bar-module-clock/useNow";
import { use } from "react";

import { css } from "../styled-system/css";
import { vstack } from "../styled-system/patterns";

/** The locale for the date; fixed for the reason in `clock/reading.ts`. */
const LOCALE = "en-US";

/** The width of a zero-padded number. */
const DIGITS = 2;

/** The hours on a 12-hour clock. */
const HALF_DAY = 12;

type Props = {
  now?: typeof wallClock | undefined;
  /**
   * Whether the desktop is locked. The lock sheet stays mounted to fade, so
   * the clock stops while unlocked rather than ticking on a hidden sheet.
   */
  locked: boolean;
};

/**
 * The large clock on the lock screen, on 12 or 24 hours as
 * {@link ClockOptionsContext} says.
 */
export const LockClock = ({ locked, now }: Props) => {
  const { format } = use(ClockOptionsContext);
  const time = useNow(now, MINUTE_MS, locked);

  return (
    <time className={clockStyles} dateTime={time.toISOString()}>
      <span className={hourStyles}>{hourAndMinute(time, format)}</span>
      <span className={dayStyles}>{day(time)}</span>
    </time>
  );
};

// A 12-hour clock leaves out AM and PM, which would crowd the time at this
// size.
const hourAndMinute = (now: Date, format: ClockOptions["format"]): string => {
  const hours = now.getHours();
  const minutes = padded(now.getMinutes());
  return format === "24h"
    ? `${padded(hours)}:${minutes}`
    : `${hours % HALF_DAY || HALF_DAY}:${minutes}`;
};

const padded = (value: number): string =>
  value.toString().padStart(DIGITS, "0");

const day = (now: Date): string =>
  now.toLocaleDateString(LOCALE, {
    day: "numeric",
    month: "long",
    weekday: "long",
  });

// Drawn on the blurred desktop, not the pane, so it needs a text shadow: the
// background may be white.
const clockStyles = vstack({
  color: "foreground",
  gap: 1,
  textShadow: "textOverPhoto",
});

const hourStyles = css({
  fontSize: "8xl",
  fontVariantNumeric: "tabular-nums",
  fontWeight: "extralight",
  letterSpacing: "tighter",
  lineHeight: "none",
});

const dayStyles = css({
  color: "color-mix(in oklab, {colors.foreground} 80%, transparent)",
  fontSize: "lg",
  fontWeight: "medium",
  letterSpacing: "wide",
});
