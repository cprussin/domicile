import { useEffect, useEffectEvent } from "react";

import { useDesk } from "./desk";

/**
 * Gives window `id`'s page the keyboard back once nothing is `over` it any
 * more. Focus lands on nothing as a pressed button goes, and no key reaches
 * the page from there.
 */
export const useKeyboardBack = (
  id: string,
  over: boolean,
  seen: boolean,
): void => {
  const { activate, active } = useDesk();
  const gone = useEffectEvent(() => {
    if (seen && active?.id === id && document.activeElement === document.body) {
      activate(id);
    }
  });
  useEffect(
    () =>
      over
        ? () => {
            gone();
          }
        : undefined,
    [over],
  );
};
