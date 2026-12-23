import type { DragEvent } from "react";

import type { Carried } from "./drag";
import { carriedIn, carries } from "./drag";
import type { Place } from "./place";
import { PlaceKind } from "./place";

/**
 * What an element that takes files has, marked `data-dropping` while they are
 * over it. Files move, or are copied with Ctrl held.
 */
export const dropProps = (onDrop: (carried: Carried) => void) => ({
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
      onDrop({ ...carried, cut: !event.ctrlKey });
    }
  },
});

/** {@link dropProps} of what shows `place`, unless files can't go there. */
export const takingIn = (
  place: Place,
  onDrop: (place: Place, carried: Carried) => void,
) =>
  place.kind === PlaceKind.Recent
    ? {}
    : dropProps((carried) => {
        onDrop(place, carried);
      });

/** How an element shows that files would go in it. */
export const DROPPING = {
  "&[data-dropping]": {
    backgroundColor: "accentTint",
    outline: "{spacing.0.5} solid {colors.accent}",
    outlineOffset: -0.5,
  },
} as const;
