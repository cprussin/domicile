import { describe, expect, it } from "bun:test";
import { spaced } from "./spaced";

const at = (text: string, cursor = new TextEncoder().encode(text).length) => ({
  anchor: cursor,
  cursor,
  text,
});

describe(spaced, () => {
  it("adds a space after a word or a sentence", () => {
    expect(spaced("Hi.", at("Hello there."), false)).toBe(" Hi.");
    expect(spaced("Hi.", at("né"), false)).toBe(" Hi.");
  });

  it("adds none at a start, after a space or an opening", () => {
    for (const text of ["", "Hello. ", "Hello.\n", "(", "“", "/"]) {
      expect(spaced("Hi.", at(text), false)).toBe("Hi.");
    }
  });

  it("reads the cursor as bytes, and types over a selection", () => {
    expect(spaced("Hi.", at("né x", 4), false)).toBe("Hi.");
    expect(
      spaced("Hi.", { anchor: 6, cursor: 11, text: "Hello world" }, false),
    ).toBe("Hi.");
  });

  it("goes by the last dictation where the editor says nothing of its text", () => {
    expect(spaced("Hi.", undefined, false)).toBe("Hi.");
    expect(spaced("Hi.", undefined, true)).toBe(" Hi.");
  });

  it("goes by the text, whatever came last, where the editor says it", () => {
    expect(spaced("Hi.", at("Hello.\n"), true)).toBe("Hi.");
    expect(spaced("Hi.", at("Hello."), false)).toBe(" Hi.");
  });
});
