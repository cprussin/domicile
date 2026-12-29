import type { DragEvent, MouseEvent } from "react";

import type { Dropped } from "./drop-props";
import { dropProps } from "./drop-props";
import type { Entry } from "./entry";
import { EntryKind } from "./entry";

/** The keys held with a click, which say how it picks. */
export type Held = Pick<MouseEvent, "ctrlKey" | "metaKey" | "shiftKey">;

/** What the user does to a file in the grid or the list. */
export type FileAct = {
  /** Starts dragging it, and the others picked with it. */
  onDrag: (entry: Entry, data: DataTransfer) => void;
  /** Puts files in the folder at `path`. */
  onDrop: (path: string, dropped: Dropped) => void;
  /** Opens its menu at a point of the window. */
  onMenu: (entry: Entry, at: { x: number; y: number }) => void;
  /** Ends giving it a new name: `undefined` to keep its own. */
  onName: (entry: Entry, name: string | undefined) => void;
  /** Opens it in its usual app, or in the one with the id `app`. */
  onOpen: (entry: Entry, app?: string) => void;
  onPick: (path: string, held: Held) => void;
};

/** How one file is shown among the others. */
export type Standing = {
  /** How many files there are, when only some are on the page. */
  count: number | undefined;
  focusable: boolean;
  /** Where it is among all `count`. */
  index: number | undefined;
  naming: boolean;
  picked: boolean;
};

/**
 * A ring on the file the keys move from, when its color does not tell: it is
 * not picked, or one of many that the keys pick.
 */
export const CURSOR = {
  "&:focus-visible:not([aria-selected=true]), [data-picking] &:focus-visible": {
    outline: "{spacing.0.5} solid {colors.accent}",
    outlineOffset: "calc({spacing.0.5} * -1)",
  },
  outlineStyle: "none",
} as const;

/** What every tile and row has to be picked, opened, dragged and dropped on. */
export const optionProps = (
  entry: Entry,
  { count, focusable, index, naming, picked }: Standing,
  { onDrag, onDrop, onMenu, onOpen, onPick }: FileAct,
) => ({
  "aria-label": entry.name,
  "aria-posinset": index === undefined ? undefined : index + 1,
  "aria-selected": picked,
  "aria-setsize": count,
  "data-path": entry.path,
  draggable: !naming && entry.was === undefined,
  onClick: (event: MouseEvent) => {
    event.stopPropagation();
    // Presses in the field for its name are the field's.
    if (!naming) {
      onPick(entry.path, event);
    }
  },
  onContextMenu: (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    onMenu(entry, { x: event.clientX, y: event.clientY });
  },
  onDoubleClick: () => {
    if (!naming) {
      onOpen(entry);
    }
  },
  onDragStart: ({ dataTransfer }: DragEvent) => {
    dataTransfer.effectAllowed = "copyMove";
    onDrag(entry, dataTransfer);
  },
  role: "option",
  tabIndex: focusable ? 0 : -1,
  ...(entry.kind === EntryKind.Folder && entry.was === undefined
    ? dropProps((carried) => {
        onDrop(entry.path, carried);
      })
    : {}),
});
