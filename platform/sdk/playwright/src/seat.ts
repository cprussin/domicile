import type { Domicile } from "./domicile.ts";

/** The script's own keyboard and pointer on the desktop. */
export type Seat = {
  readonly domicile: Domicile;
  /** Its number, which `--agent` takes. */
  readonly session: number;
  /**
   * Does `act` once every earlier one is done. The seat has one keyboard, so
   * what puts it in a window and then uses it goes through here.
   */
  readonly turn: <T>(act: () => Promise<T>) => Promise<T>;
};

export const seatOf = (domicile: Domicile, session: number): Seat => {
  let last: Promise<unknown> = Promise.resolve();
  return {
    domicile,
    session,
    turn: (act) => {
      const done = last.then(act);
      // The next goes ahead whether or not this one worked.
      last = done.catch(() => undefined);
      return done;
    },
  };
};
