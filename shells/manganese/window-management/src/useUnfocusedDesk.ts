import type { Domicile } from "@domicile-desktop/sdk/desktop/desktop";
import { useEffect } from "react";

/**
 * Takes the user's keyboard for the page while no window is active, such as on
 * an empty workspace. The client left behind would otherwise get what is typed
 * there, unseen.
 *
 * @param focusedId - The window the compositor gives the user's keyboard to.
 */
export const useUnfocusedDesk = (
  { windows }: Pick<Domicile, "windows">,
  activeId: string | undefined,
  focusedId: string | undefined,
): void => {
  useEffect(() => {
    if (activeId === undefined && focusedId !== undefined) {
      windows.focusShell();
    }
  }, [activeId, focusedId, windows]);
};
