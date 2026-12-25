import { useEffect, useState } from "react";

const MINUTE_MS = 60_000;

/** The time, to the minute. */
export const useClock = (): Date => {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    // One timer for each minute, so it never drifts from the clock.
    const timer = setTimeout(
      () => {
        setNow(new Date());
      },
      MINUTE_MS - (now.getTime() % MINUTE_MS),
    );
    return () => {
      clearTimeout(timer);
    };
  }, [now]);
  return now;
};
