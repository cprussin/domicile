import type {
  ExtensionCommand,
  ExtensionCommands,
} from "@domicile-desktop/sdk/extension";

import { chordOf } from "./chord-of";

/** An extension that fills logins. */
export type PasswordManager = {
  id: string;
  /** Its command that fills the page's login, or opens the manager. */
  command: string;
  /** Whether its badge counts the logins that match the page. */
  counts: boolean;
  /** The keys that run `command`, as `Keyboard.grab` takes them, if any. */
  chord: string | undefined;
};

/** The commands that fill a login, by name, and whether their badge counts. */
const FILL_COMMANDS: ReadonlyMap<string, boolean> = new Map([
  // Bitwarden.
  ["autofill_login", true],
  // KeePassXC-Browser.
  ["fill_username_password", false],
  // Browserpass.
  ["fillBest", false],
]);

/** An extension's command that clicks its icon. */
const OPEN_COMMAND = "_execute_action";

/** Managers whose only keys open them, for the user to pick a login. */
const OPENED: ReadonlySet<string> = new Set([
  // 1Password.
  "aeblfdkhhhdcdjpifhhbdiojplfjncoa",
  // Dashlane.
  "fdjamakpfbbddfjaooikfcpapjohcfmg",
  // Enpass.
  "kmcfomidfpdkfieipokbalgegidffkal",
  // Keeper.
  "bfogiafebfohielmmehodmfbbebbbpei",
  // Proton Pass.
  "ghmbeldphafepmbegfdlkpapadhbakde",
]);

/** The password managers among `extensions`. */
export const passwordManagersOf = (
  extensions: readonly ExtensionCommands[] | undefined,
): readonly PasswordManager[] =>
  (extensions ?? []).flatMap(({ commands, id }) => {
    const command = commands.find(
      ({ name }) =>
        FILL_COMMANDS.has(name) || (name === OPEN_COMMAND && OPENED.has(id)),
    );
    return command === undefined ? [] : [managerOf(id, command)];
  });

const managerOf = (
  id: string,
  { keys, name }: ExtensionCommand,
): PasswordManager => ({
  chord: keys === undefined ? undefined : chordOf(keys),
  command: name,
  counts: FILL_COMMANDS.get(name) ?? false,
  id,
});
