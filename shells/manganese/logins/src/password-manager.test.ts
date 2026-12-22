import { describe, expect, it } from "bun:test";
import type { ExtensionCommands } from "@domicile-desktop/sdk/extension";

import { passwordManagerOf } from "./password-manager";

/** Extension `id`, with the commands `names`. */
const extension = (id: string, ...names: string[]): ExtensionCommands => ({
  commands: names.map((name) => ({
    description: "",
    global: false,
    keys: undefined,
    name,
  })),
  id,
  name: id,
  profile: "Default",
});

describe(passwordManagerOf, () => {
  it("finds Bitwarden, which counts its matches", () => {
    expect(
      passwordManagerOf([
        extension("blocker", "toggle"),
        extension("bitwarden", "_execute_action", "autofill_login"),
      ]),
    ).toEqual({ command: "autofill_login", counts: true, id: "bitwarden" });
  });

  it("finds KeePassXC, which does not", () => {
    expect(
      passwordManagerOf([extension("keepassxc", "fill_username_password")]),
    ).toEqual({
      command: "fill_username_password",
      counts: false,
      id: "keepassxc",
    });
  });

  it("finds none before the engine says, or with none installed", () => {
    expect(passwordManagerOf(undefined)).toBeUndefined();
    expect(passwordManagerOf([extension("blocker", "toggle")])).toBeUndefined();
  });
});
