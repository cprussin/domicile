import { describe, expect, it } from "bun:test";
import { Err, Ok } from "@cprussin/option-result";
import { KeyActionKind } from "@domicile-desktop/sdk/key-action";
import { ownedChords } from "@domicile-desktop/sdk/own-keybindings";

import { ATLAS_KEYS, Command, commandOf } from "./command";
import { Way } from "./placing";

describe("commandOf", () => {
  it.each([
    ["terminal", Command.Terminal()],
    ["focus left", Command.Focus(Way.Left)],
    ["visit 3", Command.Visit(3)],
    ["go c4", Command.Go("c4")],
    ["go Reading Lake", Command.Go("Reading Lake")],
    ["web", Command.Web(undefined)],
    ["web nixos.org", Command.Web("nixos.org")],
  ])("reads `%s`", (line, command) => {
    expect(commandOf(line.split(" "))).toEqual(Ok(command));
  });

  it.each(["go", "visit 12", "dance"])("refuses `%s`", (line) => {
    expect(commandOf(line.split(" "))).toEqual(
      Err(`atlas: no command \`${line}\``),
    );
  });

  it("knows every command its keys send, and grabs each", () => {
    expect(ownedChords(ATLAS_KEYS).length).toBeGreaterThan(0);
    const sent = Object.values(ATLAS_KEYS.keybindings ?? {}).flatMap(
      (action) =>
        action.kind === KeyActionKind.SendShell ? [action.args] : [],
    );
    for (const words of sent) {
      expect(commandOf(words).isOk()).toBe(true);
    }
  });
});
