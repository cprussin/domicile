// Runs in the page `domicile dev` serves, imported by its dev module.

/**
 * `Shell`, reloading the page on the first update after it threw. An update
 * Vite applies in place, such as React's Fast Refresh, doesn't run `Shell`
 * again, so the error would stay on the screen after its fix.
 *
 * @param onUpdate - Hears each update Vite applied in place.
 */
export const reloadAfterThrow = <Arguments extends unknown[], Answer>(
  Shell: ((...given: Arguments) => Answer) | undefined,
  onUpdate: (listener: () => void) => void,
  reload: () => void,
): ((...given: Arguments) => Answer) | undefined =>
  Shell === undefined
    ? undefined
    : (...given) => {
        try {
          return Shell(...given);
        } catch (error) {
          onUpdate(reload);
          throw error;
        }
      };
