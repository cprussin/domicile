import type { ExtensionCommands } from "@domicile-desktop/sdk/extension";

/** An extension that fills logins. */
export type PasswordManager = {
  id: string;
  /** Its command that fills the page's login. */
  command: string;
  /** Whether its badge counts the logins that match the page. */
  counts: boolean;
};

/** The commands that fill a login, by name, and whether their badge counts. */
const FILL_COMMANDS: ReadonlyMap<string, boolean> = new Map([
  // Bitwarden.
  ["autofill_login", true],
  // KeePassXC-Browser.
  ["fill_username_password", false],
]);

/** The first of `extensions` with a command known to fill a login. */
export const passwordManagerOf = (
  extensions: readonly ExtensionCommands[] | undefined,
): PasswordManager | undefined =>
  (extensions ?? [])
    .flatMap(({ commands, id }) =>
      commands.flatMap(({ name }) => {
        const counts = FILL_COMMANDS.get(name);
        return counts === undefined ? [] : [{ command: name, counts, id }];
      }),
    )
    .at(0);
