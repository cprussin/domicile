// How loud the desk's sounds are, for a mixer's meters. See
// docs/SHELL-SYSTEM-ACCESS.md.

import type { System } from "./system-calls";

export type Sound = {
  /**
   * How loud `source` is, from 0 to 1, about twenty times a second: the loudest
   * it was since the last item. A microphone shows as in use while it is
   * metered, so stop when no meter shows. Refused while the desktop is locked.
   */
  loudness: System["loudness"];
};

export const sound = (calls: Pick<System, "loudness">): Sound => ({
  loudness: (source) => calls.loudness(source),
});
