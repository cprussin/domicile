/**
 * Resolves once this process is asked to stop. Asked again while it stops, it
 * goes on stopping.
 *
 * Its handlers stay, unlike `once`'s, which are gone by the time the next one
 * runs: Rolldown's, from `signal-exit`, then finds no other and ends the
 * process.
 */
export const untilStopped = (): Promise<void> =>
  new Promise((resolve) => {
    const stop = () => {
      resolve();
    };
    process.on("SIGINT", stop);
    process.on("SIGTERM", stop);
  });
