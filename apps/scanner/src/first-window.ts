/**
 * Whether this is the only window of the app, which it then stays until it
 * closes. A second one must not touch the pages the first keeps.
 */
export const isFirstWindow = (
  locks: Pick<LockManager, "request">,
): Promise<boolean> =>
  new Promise((resolve, reject) => {
    locks
      .request("kept pages", { ifAvailable: true }, (lock) => {
        resolve(lock !== null);
        // Held until the window closes.
        return lock === null ? undefined : new Promise(() => undefined);
      })
      .catch(reject);
  });
