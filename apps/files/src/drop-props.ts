import type { DragEvent } from "react";

import { carriedIn, carries } from "./drag";
import type { Place } from "./place";
import { PlaceKind } from "./place";

export enum DroppedKind {
  Paths,
  Contents,
}

/** What was let go of over a place. */
export const Dropped = {
  /** Files with no place of their own, such as a picture from a web page. */
  Contents: (files: readonly File[]) => ({
    files,
    kind: DroppedKind.Contents as const,
  }),
  /**
   * Files on a drive: whether they move, or are copied, or `undefined` as it
   * suits the place.
   */
  Paths: (cut: boolean | undefined, paths: readonly string[]) => ({
    cut,
    kind: DroppedKind.Paths as const,
    paths,
  }),
};

export type Dropped = ReturnType<(typeof Dropped)[keyof typeof Dropped]>;

/**
 * What an element that takes files has, marked `data-dropping` while they are
 * over it. Ctrl held copies them, and Shift moves them. `contents` is whether
 * it takes files that are on no drive yet.
 */
export const dropProps = (
  onDrop: (dropped: Dropped) => void,
  contents = true,
) => ({
  onDragLeave: ({ currentTarget, relatedTarget }: DragEvent<HTMLElement>) => {
    if (
      !(relatedTarget instanceof Node && currentTarget.contains(relatedTarget))
    ) {
      delete currentTarget.dataset.dropping;
    }
  },
  onDragOver: (event: DragEvent<HTMLElement>) => {
    const { ctrlKey, currentTarget, dataTransfer } = event;
    const held = carries(dataTransfer);
    if (held || (contents && dataTransfer.types.includes(CONTENTS))) {
      event.preventDefault();
      event.stopPropagation();
      dataTransfer.dropEffect = ctrlKey || !held ? "copy" : "move";
      // One it is in was marked on the way here.
      for (const other of currentTarget.ownerDocument.querySelectorAll<HTMLElement>(
        "[data-dropping]",
      )) {
        delete other.dataset.dropping;
      }
      currentTarget.dataset.dropping = "";
    }
  },
  onDrop: (event: DragEvent<HTMLElement>) => {
    delete event.currentTarget.dataset.dropping;
    const dropped = droppedIn(event, contents);
    if (dropped !== undefined) {
      event.preventDefault();
      event.stopPropagation();
      onDrop(dropped);
    }
  },
});

/** The type a drag has that holds files themselves. */
const CONTENTS = "Files";

const droppedIn = (
  event: DragEvent,
  contents: boolean,
): Dropped | undefined => {
  const carried = carriedIn(event.dataTransfer);
  if (carried !== undefined) {
    return Dropped.Paths(cutBy(event), carried.paths);
  } else if (contents && event.dataTransfer.types.includes(CONTENTS)) {
    return Dropped.Contents([...event.dataTransfer.files]);
  } else {
    return undefined;
  }
};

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
      }, place.kind === PlaceKind.Folder);

/** How an element shows that files would go in it. */
export const DROPPING = {
  "&[data-dropping]": {
    backgroundColor: "accentTint",
    outline: "{spacing.0.5} solid {colors.accent}",
    outlineOffset: -0.5,
  },
} as const;
