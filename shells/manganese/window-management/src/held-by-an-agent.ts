import type { Seat } from "@domicile-desktop/sdk/desktop/seats";

import { appIdOf, browserIdOf } from "./window";

/**
 * Whether an agent's seat holds window `id`. Seats name a client's window by
 * its app id and a browser window by the engine's id for it.
 */
export const heldByAnAgent = (
  seats: readonly Seat[] | undefined,
  id: string,
): boolean => {
  const named = appIdOf(id) ?? browserIdOf(id);
  return named !== undefined && seatHolding(seats, named) !== undefined;
};

/**
 * The id of the agent's seat holding the window seats name `named`, or
 * `undefined` when none does, as once the user took it over.
 */
export const seatHolding = (
  seats: readonly Seat[] | undefined,
  named: string,
): string | undefined => seats?.find(({ holds }) => holds.includes(named))?.id;
