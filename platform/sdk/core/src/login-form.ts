// Where a login goes in a window, and what to type there. See
// docs/SHELL-SYSTEM-ACCESS.md.

/**
 * A window's login fields, each named by an opaque ref. An app that asks in
 * two steps shows one at a time.
 */
export type LoginForm = {
  readonly username: string | undefined;
  readonly password: string | undefined;
};

/** What to type, and the {@link LoginForm} field it goes in. */
export type FilledField = { readonly field: string; readonly value: string };

export type FilledLogin = {
  readonly username?: FilledField | undefined;
  readonly password?: FilledField | undefined;
};
