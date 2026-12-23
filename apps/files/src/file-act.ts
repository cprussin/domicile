import type { MouseEvent } from "react";

import type { Entry } from "./entry";

/** The keys held with a click, which say how it picks. */
export type Held = Pick<MouseEvent, "ctrlKey" | "metaKey" | "shiftKey">;

/** What the user does to a file in the grid or the list. */
export type FileAct = {
  /** Opens it in its usual app, or in the one with the id `app`. */
  onOpen: (entry: Entry, app?: string) => void;
  onPick: (path: string, held: Held) => void;
};

/** What every tile and row has to be picked and opened by. */
export const optionProps = (
  entry: Entry,
  { focusable, picked }: { focusable: boolean; picked: boolean },
  { onOpen, onPick }: FileAct,
) => ({
  "aria-label": entry.name,
  "aria-selected": picked,
  "data-path": entry.path,
  onClick: (event: MouseEvent) => {
    event.stopPropagation();
    onPick(entry.path, event);
  },
  onDoubleClick: () => {
    onOpen(entry);
  },
  role: "option",
  tabIndex: focusable ? 0 : -1,
});
