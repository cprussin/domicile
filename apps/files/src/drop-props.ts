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
 * over it. Ctrl held copies them, as they are from another app, and Shift moves
 * them. `contents` is whether it takes files that are on no drive yet.
 */
export const dropProps = (
  onDrop: (dropped: Dropped) => void,
  contents = true,
) => {
  const onDragOver = (event: DragEvent<HTMLElement>) => {
    const { ctrlKey, currentTarget, dataTransfer } = event;
    const held = carries(dataTransfer);
    if (held || (contents && dataTransfer.types.includes(CONTENTS))) {
      event.preventDefault();
      event.stopPropagation();
      dataTransfer.dropEffect =
        ctrlKey || isFromAnotherApp(dataTransfer) ? "copy" : "move";
      // One it is in was marked on the way here.
      for (const other of currentTarget.ownerDocument.querySelectorAll<HTMLElement>(
        "[data-dropping]",
      )) {
        delete other.dataset.dropping;
      }
      currentTarget.dataset.dropping = "";
    }
  };
  return {
    // A drag let go of as soon as it gets here has no move over this.
    onDragEnter: onDragOver,
    onDragLeave: ({ currentTarget, relatedTarget }: DragEvent<HTMLElement>) => {
      if (
        !(
          relatedTarget instanceof Node && currentTarget.contains(relatedTarget)
        )
      ) {
        delete currentTarget.dataset.dropping;
      }
    },
    onDragOver,
    onDrop: (event: DragEvent<HTMLElement>) => {
      delete event.currentTarget.dataset.dropping;
      const dropped = droppedIn(event, contents);
      if (dropped !== undefined) {
        event.preventDefault();
        event.stopPropagation();
        onDrop(dropped);
      }
    },
  };
};

/** The type a drag has that holds files themselves. */
const CONTENTS = "Files";

/** Another app's drag holds its files too, where this one's only names them. */
const isFromAnotherApp = ({ types }: Pick<DataTransfer, "types">): boolean =>
  types.includes(CONTENTS);

const droppedIn = (
  event: DragEvent,
  contents: boolean,
): Dropped | undefined => {
  const carried = carriedIn(event.dataTransfer);
  const held = contents && event.dataTransfer.types.includes(CONTENTS);
  // Another app's names no path that is not UTF-8.
  if (carried !== undefined && (carried.paths.length > 0 || !held)) {
    return Dropped.Paths(cutBy(event), carried.paths);
  } else if (held) {
    return Dropped.Contents([...event.dataTransfer.files]);
  } else {
    return undefined;
  }
};

const cutBy = ({
  ctrlKey,
  dataTransfer,
  shiftKey,
}: Pick<DragEvent, "ctrlKey" | "dataTransfer" | "shiftKey">):
  | boolean
  | undefined => {
  if (ctrlKey) {
    return false;
  } else if (shiftKey) {
    return true;
  } else {
    return isFromAnotherApp(dataTransfer) ? false : undefined;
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
