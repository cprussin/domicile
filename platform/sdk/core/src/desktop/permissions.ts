// What this shell may do, and asking the user for more. See
// docs/SHELL-PERMISSIONS.md.

import type { System } from "./system-calls";

export type Permissions = {
  /**
   * Whether the shell may use `permission` now, on `site` if one is given: any
   * address of the website, such as "https://mail.google.com". Asks nobody.
   * Throws a `TypeError` for a `site` that is no address.
   */
  allows: System["allowsPermission"];
  /**
   * Ask the user to let the shell use `permission`, which its package must
   * list, on a screen Domicile draws. Resolves with whether they do.
   *
   * They are asked once. After that this resolves with the answer they gave, so
   * call it each time the user reaches for what needs it, and not before.
   *
   * `site` asks to use one website alone, for `"signed-in-pages"`. `domicile.sites`
   * in the package's `package.json` lists it.
   *
   * `reason` is shown to them as your words, such as "For the Record button".
   * Fails {@link SystemErrorKind.PermissionDenied} for a permission the package
   * does not list, and {@link SystemErrorKind.Locked} while the desk is locked.
   */
  ask: System["askPermission"];
};

export const permissions = (
  calls: Pick<System, "allowsPermission" | "askPermission">,
): Permissions => ({
  allows: (permission, options) => calls.allowsPermission(permission, options),
  ask: (permission, options) => calls.askPermission(permission, options),
});
