import { describe, expect, it } from "bun:test";
import { acceleratorOf } from "@domicile-desktop/sdk/app-menu";

import { chordOf } from "./chord-of";

describe(chordOf, () => {
  it.each([
    ["Ctrl+Shift+L", "Ctrl+Shift+l"],
    ["Alt+Shift+U", "Alt+Shift+u"],
    ["Ctrl+Shift+9", "Ctrl+Shift+9"],
    ["Ctrl+Shift+.", "Ctrl+Shift+period"],
    ["Alt+Up", "Alt+Up"],
    ["Ctrl+PageDown", "Ctrl+Next"],
    ["Super+Space", "Meta+space"],
    ["F6", "F6"],
  ])("spells %s as %s", (keys, chord) => {
    const accelerator = acceleratorOf(keys);
    expect(accelerator && chordOf(accelerator)).toBe(chord);
  });
});
