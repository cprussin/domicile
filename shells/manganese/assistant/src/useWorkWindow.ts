import type { Seat } from "@domicile-desktop/sdk/desktop/seats";
import { useState } from "react";
import type { DeskWindow } from "./desk-window";

/** What the assistant calls itself on the desk, as every agent does. */
const SEAT_NAME = "Assistant";

/**
 * The window the assistant works in: the one its keyboard is in, or else the
 * one it took last. Once it lets go of the desk, the last one, while open.
 */
export const useWorkWindow = (
  windows: readonly DeskWindow[],
  seats: readonly Seat[] | undefined,
): DeskWindow | undefined => {
  const seat = seats?.find(({ name }) => name === SEAT_NAME);
  const id = seat?.focused ?? seat?.holds.at(-1);
  const [last, setLast] = useState(id);
  if (id !== undefined && id !== last) {
    setLast(id);
  }
  return windows.find((window) => window.id === (id ?? last));
};
