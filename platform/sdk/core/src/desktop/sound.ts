// How loud the desk's sounds are, for a mixer's meters. See
// docs/SHELL-SYSTEM-ACCESS.md.

import type { System } from "./system-calls";

export type Sound = {
  loudness: System["loudness"];
};

export const sound = (calls: Pick<System, "loudness">): Sound => ({
  loudness: (source) => calls.loudness(source),
});
