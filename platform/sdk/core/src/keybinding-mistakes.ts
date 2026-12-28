// Finds what a shell's keybindings bind to no action, such as a helper it
// named but did not call. Type checking refuses these, but a shell runs
// unchecked.

import { KeyActionKind } from "./key-action";
import type { ShellKeybindings } from "./own-keybindings";

/** One line per binding of `own` that runs nothing: where it is, and why. */
export const keybindingMistakes = (
  own: ShellKeybindings,
): readonly string[] => [
  ...Object.keys(own)
    .filter((key) => key !== "keybindings" && key !== "modes")
    .map(
      (key) =>
        `${key}: no such option; bind a chord in \`keybindings\`, or in a mode of \`modes\``,
    ),
  ...[
    ["keybindings", own.keybindings ?? {}] as const,
    ...Object.entries(own.modes ?? {}).map(
      ([mode, bindings]) => [`modes.${mode}`, bindings] as const,
    ),
  ].flatMap(([at, bindings]) =>
    Object.entries(bindings)
      .filter(([, action]) => !isKeyAction(action))
      .map(([chord, action]) => `${at}.${chord}${whyNot(action)}`),
  ),
];

/** Whether `bound` is an action, and for a hold, one of two actions. */
export const isKeyAction = (bound: unknown): boolean => {
  if (typeof bound !== "object" || bound === null || !("kind" in bound)) {
    return false;
  } else {
    switch (bound.kind) {
      case KeyActionKind.SendShell:
      case KeyActionKind.Exec:
      case KeyActionKind.Run:
      case KeyActionKind.Mode: {
        return true;
      }
      case KeyActionKind.Hold: {
        return (
          "press" in bound &&
          isKeyAction(bound.press) &&
          "release" in bound &&
          isKeyAction(bound.release)
        );
      }
      default: {
        return false;
      }
    }
  }
};

const whyNot = (bound: unknown): string =>
  typeof bound === "function"
    ? ": a function is not an action; call it, such as `nightLight()` for `nightLight`"
    : `: ${JSON.stringify(bound)} is not an action`;
