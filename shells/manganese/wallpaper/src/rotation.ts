// Which photograph a theme's rotation shows on each step, kept steady when its
// list changes.

import type { Order } from "./order";

/** A theme's list, and where in its steps the list took over. */
export type Rotation = {
  /** The photograph on the step before `start`, which may be fading out. */
  readonly before: string | undefined;
  /** The photograph that opens the first pass, whatever the order. */
  readonly first: string | undefined;
  readonly photos: readonly string[];
  /** The step the first pass over `photos` starts on. */
  readonly start: number;
};

/** The rotation of `photos` from its first step. */
export const startRotation = (photos: readonly string[]): Rotation => ({
  before: undefined,
  first: undefined,
  photos,
  start: 0,
});

/**
 * `rotation` with `photos` for its list from `step` on. The photograph on
 * screen stays if the list still has it. A list that says the same changes
 * nothing.
 */
export const withPhotos = (
  rotation: Rotation,
  photos: readonly string[],
  order: Order,
  step: number,
): Rotation => {
  if (isSame(rotation.photos, photos)) {
    return rotation;
  } else {
    const shown = photoAt(rotation, order, step);
    return shown === undefined
      ? startRotation(photos)
      : {
          before: photoAt(rotation, order, step - 1),
          first: photos.includes(shown) ? shown : undefined,
          photos,
          start: step,
        };
  }
};

/**
 * The photograph `rotation` shows on `step`, in its pass's `order`.
 * `undefined` for an empty list, and for a step that is over.
 */
export const photoAt = (
  { before, first, photos, start }: Rotation,
  order: Order,
  step: number,
): string | undefined => {
  const since = step - start;
  if (since < 0) {
    return since === -1 ? before : undefined;
  } else {
    const pass = Math.floor(since / photos.length);
    const ordered = order(photos, pass);
    return (
      pass === 0 && first !== undefined ? opening(ordered, first) : ordered
    )[since % photos.length];
  }
};

/** `photos` with `first` moved to the front. */
const opening = (
  photos: readonly string[],
  first: string,
): readonly string[] => [first, ...photos.toSpliced(photos.indexOf(first), 1)];

const isSame = (one: readonly string[], other: readonly string[]): boolean =>
  one.length === other.length &&
  one.every((photo, index) => photo === other[index]);
