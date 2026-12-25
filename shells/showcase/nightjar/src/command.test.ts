import { describe, expect, it } from "bun:test";
import { Err, Ok } from "@cprussin/option-result";
import { KeyActionKind } from "@domicile-desktop/sdk/key-action";

import { CommandKind, commandOf, NIGHTJAR_KEYS, PHRASES } from "./command";
import { Arrangement, Direction, Split } from "./layout";

describe("commandOf", () => {
  it("reads each command's words", () => {
    expect(commandOf(["focus", "left"])).toEqual(
      Ok({ direction: Direction.Left, kind: CommandKind.Focus }),
    );
    expect(commandOf(["split", "below"])).toEqual(
      Ok({ kind: CommandKind.Split, split: Split.Below }),
    );
    expect(commandOf(["session", "4"])).toEqual(
      Ok({ kind: CommandKind.Session, session: 4 }),
    );
    expect(commandOf(["layout", "tall"])).toEqual(
      Ok({ arrangement: Arrangement.Tall, kind: CommandKind.Layout }),
    );
    expect(commandOf(["web"])).toEqual(
      Ok({ kind: CommandKind.Web, typed: undefined }),
    );
  });

  it("says why it runs nothing for other words", () => {
    expect(commandOf(["session", "12"])).toEqual(
      Err("nightjar: no command `session 12`"),
    );
  });

  it("knows every command its keys and its prompt offer", () => {
    const sent = Object.values(NIGHTJAR_KEYS.keybindings ?? {}).flatMap(
      (action) =>
        action.kind === KeyActionKind.SendShell ? [action.args] : [],
    );
    for (const words of [...sent, ...PHRASES.map((line) => line.split(" "))]) {
      expect(commandOf(words).isOk()).toBe(true);
    }
  });
});
