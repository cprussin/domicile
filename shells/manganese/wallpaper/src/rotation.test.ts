import { describe, expect, it } from "bun:test";

import type { Order } from "./order";
import { inOrder } from "./order";
import type { Rotation } from "./rotation";
import { photoAt, startRotation, withPhotos } from "./rotation";

const ABC = ["a", "b", "c"];

/** The photographs on `steps` steps from `from`. */
const shown = (rotation: Rotation, from: number, steps: number, order: Order) =>
  Array.from({ length: steps }, (_, index) =>
    photoAt(rotation, order, from + index),
  );

describe("a rotation", () => {
  it("shows each pass in its order", () => {
    const backwards: Order = (photos, pass) =>
      pass === 0 ? photos : photos.toReversed();

    expect(shown(startRotation(ABC), 0, 6, backwards)).toEqual([
      "a",
      "b",
      "c",
      "c",
      "b",
      "a",
    ]);
  });

  it("keeps the photograph on screen, then shows every other one of a new list", () => {
    const rotation = withPhotos(
      startRotation(ABC),
      ["a", "b", "new", "c"],
      inOrder,
      1,
    );

    expect(shown(rotation, 1, 5, inOrder)).toEqual(["b", "a", "new", "c", "a"]);
  });

  it("keeps the photograph fading out, though the new list lacks it", () => {
    const rotation = withPhotos(startRotation(ABC), ["b", "c"], inOrder, 1);

    expect(photoAt(rotation, inOrder, 0)).toBe("a");
  });

  it("starts the new list over when it lacks the photograph on screen", () => {
    const rotation = withPhotos(startRotation(ABC), ["c", "d"], inOrder, 1);

    expect(shown(rotation, 1, 3, inOrder)).toEqual(["c", "d", "c"]);
  });

  it("goes on as it was when a new list says the same", () => {
    const rotation = startRotation(ABC);

    expect(withPhotos(rotation, [...ABC], inOrder, 2)).toBe(rotation);
  });

  it("shows nothing for an empty list, then a list that comes mid-fade", () => {
    const empty = startRotation([]);

    expect(photoAt(empty, inOrder, 1)).toBeUndefined();
    // The step before is still mounted, so it needs a photograph too.
    expect(shown(withPhotos(empty, ABC, inOrder, 1), 0, 2, inOrder)).toEqual([
      "a",
      "b",
    ]);
  });
});
