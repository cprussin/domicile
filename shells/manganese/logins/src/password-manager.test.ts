import { describe, expect, it } from "bun:test";
import { acceleratorOf } from "@domicile-desktop/sdk/app-menu";
import type { ExtensionCommands } from "@domicile-desktop/sdk/extension";

import { passwordManagersOf } from "./password-manager";

const ONE_PASSWORD = "aeblfdkhhhdcdjpifhhbdiojplfjncoa";

/** Extension `id`, with the keys of each of its commands, or "" for none. */
const extension = (
  id: string,
  commands: Record<string, string>,
): ExtensionCommands => ({
  commands: Object.entries(commands).map(([name, keys]) => ({
    description: "",
    global: false,
    keys: acceleratorOf(keys),
    name,
  })),
  id,
  name: id,
  profile: "Default",
});

describe(passwordManagersOf, () => {
  it("finds Bitwarden, which counts its matches, by its fill command's keys", () => {
    expect(
      passwordManagersOf([
        extension("blocker", { toggle: "Alt+B" }),
        extension("bitwarden", {
          _execute_action: "Ctrl+Shift+U",
          autofill_login: "Ctrl+Shift+L",
        }),
      ]),
    ).toEqual([
      {
        chord: "Ctrl+Shift+l",
        command: "autofill_login",
        counts: true,
        id: "bitwarden",
      },
    ]);
  });

  it("finds KeePassXC, which does not count, with the keys the user gave it", () => {
    expect(
      passwordManagersOf([
        extension("keepassxc", { fill_username_password: "Ctrl+Shift+K" }),
      ]),
    ).toEqual([
      {
        chord: "Ctrl+Shift+k",
        command: "fill_username_password",
        counts: false,
        id: "keepassxc",
      },
    ]);
  });

  it("finds 1Password by the keys that open it, not those that lock it", () => {
    expect(
      passwordManagersOf([
        extension(ONE_PASSWORD, {
          _execute_action: "Ctrl+Shift+X",
          lock: "Ctrl+Shift+L",
        }),
      ]),
    ).toEqual([
      {
        chord: "Ctrl+Shift+x",
        command: "_execute_action",
        counts: false,
        id: ONE_PASSWORD,
      },
    ]);
  });

  it("finds one whose keys the user cleared, with none", () => {
    expect(
      passwordManagersOf([extension("bitwarden", { autofill_login: "" })]).map(
        ({ chord }) => chord,
      ),
    ).toEqual([undefined]);
  });

  it("finds none before the engine says, or with none installed", () => {
    expect(passwordManagersOf(undefined)).toEqual([]);
    expect(
      passwordManagersOf([extension("blocker", { _execute_action: "Alt+B" })]),
    ).toEqual([]);
  });
});
