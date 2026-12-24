// Focus, when the control that had it goes as the view changes.

import { useEffect, useRef } from "react";

/**
 * Focuses what `find` finds once any of `shown` changes, if the change took
 * away the control that had focus.
 */
export const useKeptFocus = (
  shown: readonly unknown[],
  find: () => HTMLElement | null | undefined,
) => {
  const last = useRef(shown);
  useEffect(() => {
    const changed = shown.some((value, at) => value !== last.current[at]);
    last.current = shown;
    if (changed && isFocusLost()) {
      find()?.focus();
    }
  });
};

/** The heading of the view shown. */
export const findHeading = () => document.querySelector<HTMLElement>("h1");

/**
 * The heading of the view shown, or its first button: with no scanner there
 * is no heading, but a button that looks again.
 */
export const findShown = () =>
  findHeading() ?? document.querySelector<HTMLElement>("main button");

/** Whether nothing has focus, as when what had it is gone. */
export const isFocusLost = (): boolean =>
  document.activeElement === null || document.activeElement === document.body;
