/** Hands on what it hears, no more often than its period. */
export type Throttle<T> = {
  hear: (value: T) => void;
  /** Drops what waits. */
  stop: () => void;
};

/**
 * Calls `then` with a value as it is heard, but at most once every `ms`. Of the
 * values heard in between, only the last is handed on, when the time is up.
 */
export const atMostEvery = <T>(
  ms: number,
  then: (value: T) => void,
): Throttle<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let waiting: { value: T } | undefined;
  const handOn = (value: T) => {
    timer = setTimeout(() => {
      timer = undefined;
      if (waiting !== undefined) {
        const last = waiting;
        waiting = undefined;
        handOn(last.value);
      }
    }, ms);
    then(value);
  };
  return {
    hear: (value) => {
      if (timer === undefined) {
        handOn(value);
      } else {
        waiting = { value };
      }
    },
    stop: () => {
      clearTimeout(timer);
      timer = undefined;
      waiting = undefined;
    },
  };
};
