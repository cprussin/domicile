import { describe, expect, it } from "bun:test";
import { endOf } from "./end-of";

describe(endOf, () => {
  it("leaves a text that fits as it is", () => {
    expect(endOf("é é", 5)).toBe("é é");
  });

  it("keeps the last whole words of one that doesn't", () => {
    expect(endOf("one two three", 10)).toBe("…three");
    // The cut falls inside the first é.
    expect(endOf("ééé four", 9)).toBe("…four");
  });
});
