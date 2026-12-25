import { describe, expect, it } from "bun:test";
import { Err, Ok } from "@cprussin/option-result";
import { KeyActionKind } from "@domicile-desktop/sdk/key-action";

import { CommandKind, commandOf, STIPPLE_KEYS } from "./command";

describe("commandOf", () => {
  it("reads each command's words", () => {
    expect(commandOf(["terminal"])).toEqual(Ok({ kind: CommandKind.Terminal }));
    expect(commandOf(["web", "nixos.org"])).toEqual(
      Ok({ kind: CommandKind.Web, typed: "nixos.org" }),
    );
    expect(commandOf(["web", "open", "source"])).toEqual(
      Ok({ kind: CommandKind.Web, typed: "open source" }),
    );
    expect(commandOf(["web"])).toEqual(
      Ok({ kind: CommandKind.Web, typed: undefined }),
    );
    expect(commandOf(["look", "grays"])).toEqual(
      Ok({ kind: CommandKind.Look, shades: "grays" }),
    );
    expect(commandOf(["window", "next"])).toEqual(
      Ok({ by: 1, kind: CommandKind.Step }),
    );
  });

  it("says why it runs nothing for other words", () => {
    expect(commandOf(["look", "sepia"])).toEqual(
      Err("stipple: no command `look sepia`"),
    );
  });

  it("knows every command its own keys send", () => {
    for (const action of Object.values(STIPPLE_KEYS.keybindings ?? {})) {
      if (action.kind === KeyActionKind.SendShell) {
        expect(commandOf(action.args).isOk()).toBe(true);
      }
    }
  });
});
