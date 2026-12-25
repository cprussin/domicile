import { describe, expect, it } from "bun:test";

import { KeyAction } from "./key-action";
import { keybindingMistakes } from "./keybinding-mistakes";
import type { ShellKeybindings } from "./own-keybindings";

const nightLight = () => KeyAction.SendShell(["night-light"]);

describe("keybindingMistakes", () => {
  it("finds none in bindings that each name an action", () => {
    expect(
      keybindingMistakes({
        keybindings: {
          "Meta+i": nightLight(),
          "Meta+Space": KeyAction.Hold(nightLight(), KeyAction.Mode("default")),
        },
        modes: { resize: { Escape: KeyAction.Mode("default") } },
      }),
    ).toEqual([]);
  });

  it("names a chord bound to a helper that was not called", () => {
    expect(
      keybindingMistakes({
        // @ts-expect-error a function is no action.
        keybindings: { "Meta+i": nightLight },
      }),
    ).toEqual([
      "keybindings.Meta+i: a function is not an action; call it, such as `nightLight()` for `nightLight`",
    ]);
  });

  it("names a chord of another mode bound to what is no action", () => {
    expect(
      keybindingMistakes({
        modes: {
          resize: {
            // @ts-expect-error a hold's release is an action.
            Space: KeyAction.Hold(nightLight(), nightLight),
            // @ts-expect-error a command's text is no action.
            w: "kill",
          },
        },
      }),
    ).toEqual([
      'modes.resize.Space: {"kind":3,"press":{"args":["night-light"],"kind":0}} is not an action',
      'modes.resize.w: "kill" is not an action',
    ]);
  });

  it("names a chord written beside `keybindings` rather than in it", () => {
    // Not a literal, which is where TypeScript refuses it.
    const own: ShellKeybindings = Object.assign(
      { keybindings: {} },
      { "Meta+Return": nightLight() },
    );

    expect(keybindingMistakes(own)).toEqual([
      "Meta+Return: no such option; bind a chord in `keybindings`, or in a mode of `modes`",
    ]);
  });
});
