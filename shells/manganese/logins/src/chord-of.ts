import type { Accelerator } from "@domicile-desktop/sdk/app-menu";

/** The XKB keysyms of the keys whose names aren't their own. */
const KEYSYMS: ReadonlyMap<string, string> = new Map([
  [" ", "space"],
  [",", "comma"],
  [".", "period"],
  ["ArrowDown", "Down"],
  ["ArrowLeft", "Left"],
  ["ArrowRight", "Right"],
  ["ArrowUp", "Up"],
  ["PageDown", "Next"],
  ["PageUp", "Prior"],
]);

/** An extension's keys as the chord `Keyboard.grab` takes. */
export const chordOf = ({ alt, ctrl, key, meta, shift }: Accelerator): string =>
  [
    ...(ctrl ? ["Ctrl"] : []),
    ...(alt ? ["Alt"] : []),
    ...(shift ? ["Shift"] : []),
    ...(meta ? ["Meta"] : []),
    KEYSYMS.get(key) ?? (/^[A-Z]$/.test(key) ? key.toLowerCase() : key),
  ].join("+");
