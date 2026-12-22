import { createContext } from "react";

/**
 * How a panel's heading names the popup it is in: called with the heading's
 * id once it is in the page, and what it returns once it leaves. `undefined`
 * outside a popup.
 */
export const PopupName = createContext<
  ((headingId: string) => () => void) | undefined
>(undefined);
