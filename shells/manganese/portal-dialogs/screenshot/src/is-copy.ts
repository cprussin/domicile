import { shortcutKey } from "@domicile-desktop/sdk/shortcut-key";

/** Whether `event` is Ctrl+C, with no other modifier. */
export const isCopy = (event: KeyboardEvent): boolean =>
  event.ctrlKey &&
  !event.altKey &&
  !event.metaKey &&
  !event.shiftKey &&
  shortcutKey(event).toLowerCase() === "c";
