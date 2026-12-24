/**
 * Resolves once `holds`, checked now and on each change `watch` reports. Never
 * resolves once `signal` aborts.
 */
export const until = (
  watch: (changed: () => void) => () => void,
  holds: () => boolean,
  signal: AbortSignal,
): Promise<void> =>
  new Promise((resolve) => {
    if (holds()) {
      resolve();
    } else if (!signal.aborted) {
      const unwatch = watch(() => {
        if (holds()) {
          unwatch();
          resolve();
        }
      });
      signal.addEventListener(
        "abort",
        () => {
          unwatch();
        },
        { once: true },
      );
    }
  });
