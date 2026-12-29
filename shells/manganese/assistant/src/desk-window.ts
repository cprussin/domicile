// The window the user is in when they call the assistant.

/** Which kind of window a {@link DeskWindow} is. */
export enum DeskWindowKind {
  App,
  Browser,
}

/** A window, by the id the desktop's tools know it by. */
export type DeskWindow = {
  readonly id: string;
  readonly kind: DeskWindowKind;
  readonly title: string;
};
