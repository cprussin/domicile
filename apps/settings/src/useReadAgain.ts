import { useCallback, useEffect, useState } from "react";

/** How often it is read again while shown. */
const EVERY_MS = 3000;

/**
 * What `read` answers, read again every few seconds and on `reload`:
 * `undefined` until the first answer. `failure` is why the last read failed.
 */
export const useReadAgain = <T>(read: () => Promise<T>) => {
  const [answer, setAnswer] = useState<{ value: T } | undefined>(undefined);
  const [failure, setFailure] = useState<unknown>(undefined);

  const reload = useCallback(() => {
    read().then(
      (value) => {
        setAnswer({ value });
        setFailure(undefined);
      },
      (error: unknown) => {
        setFailure(error);
      },
    );
  }, [read]);

  useEffect(() => {
    reload();
    const reading = setInterval(reload, EVERY_MS);
    return () => {
      clearInterval(reading);
    };
  }, [reload]);

  return { answer, failure, reload };
};
