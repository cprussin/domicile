import { describe, expect, it } from "bun:test";

import { dimensionsOf, lengthOf } from "./facts";

describe(lengthOf, () => {
  it("reads as a clock, with hours only when there are some", () => {
    expect(lengthOf(6.6)).toEqual([["Length", "0:07"]]);
    expect(lengthOf(187)).toEqual([["Length", "3:07"]]);
    expect(lengthOf(3729)).toEqual([["Length", "1:02:09"]]);
  });

  it("says nothing when the file doesn't", () => {
    expect(lengthOf(Number.POSITIVE_INFINITY)).toEqual([]);
  });
});

describe(dimensionsOf, () => {
  it("is the width, then the height", () => {
    expect(dimensionsOf(4000, 3000)).toEqual([["Dimensions", "4000 × 3000"]]);
  });
});
