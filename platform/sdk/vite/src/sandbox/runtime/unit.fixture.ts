// Units for tests.

import type { Unit } from "../attribution";

/** A unit of the shell's own, granted nothing but what `grants` says. */
export const unit = (name: string, grants: Partial<Unit> = {}): Unit => ({
  dependency: false,
  endpoints: [],
  name,
  network: false,
  programs: [],
  renderer: false,
  unlimited: false,
  ...grants,
});
