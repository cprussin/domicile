import type { DragEvent } from "react";

import { carriedIn, carries } from "./drag";
import type { Place } from "./place";
import { PlaceKind } from "./place";

/** Files let go of over a place. */
export type Dropped = {
  /** Whether they move, or are copied: `undefined` as it suits the place. */
  cut: boolean | undefined;
  paths: readonly string[];
};

/**
 * What an element that takes files has, marked `data-dropping` while they are
 * over it. Ctrl held copies them, and Shift moves them.
 */
export const dropProps = (onDrop: (dropped: Dropped) => void) => ({
  onDragLeave: ({ currentTarget, relatedTarget }: DragEvent<HTMLElement>) => {
    if (
      !(relatedTarget instanceof Node && currentTarget.contains(relatedTarget))
    ) {
      delete currentTarget.dataset.dropping;
    }
  },
  onDragOver: (event: DragEvent<HTMLElement>) => {
    if (carries(event.dataTransfer)) {
      event.preventDefault();
      event.stopPropagation();
      event.dataTransfer.dropEffect = event.ctrlKey ? "copy" : "move";
      event.currentTarget.dataset.dropping = "";
    }
  },
  onDrop: (event: DragEvent<HTMLElement>) => {
    delete event.currentTarget.dataset.dropping;
    const carried = carriedIn(event.dataTransfer);
    if (carried !== undefined) {
      event.preventDefault();
      event.stopPropagation();
      onDrop({ cut: cutBy(event), paths: carried.paths });
    }
  },
});

const cutBy = ({
  ctrlKey,
  shiftKey,
}: Pick<DragEvent, "ctrlKey" | "shiftKey">): boolean | undefined => {
  if (ctrlKey) {
    return false;
  } else {
    return shiftKey ? true : undefined;
  }
};

/** {@link dropProps} of what shows `place`, unless files can't go there. */
export const takingIn = (
  place: Place,
  onDrop: (place: Place, dropped: Dropped) => void,
) =>
  place.kind === PlaceKind.Recent
    ? {}
    : dropProps((dropped) => {
        onDrop(place, dropped);
      });

/** How an element shows that files would go in it. */
export const DROPPING = {
  "&[data-dropping]": {
    backgroundColor: "accentTint",
    outline: "{spacing.0.5} solid {colors.accent}",
    outlineOffset: -0.5,
  },
} as const;
