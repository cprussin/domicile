import { describe, expect, it } from "bun:test";

import { used, withListed } from "./recent";

describe("recent", () => {
  it("keeps what is listed, adds what is new as the least recent", () => {
    expect(withListed(["b", "a"], ["a", "c"])).toEqual(["a", "c"]);
  });

  it("keeps the list itself when nothing changed", () => {
    const was = ["b", "a"];
    expect(withListed(was, ["a", "b"])).toBe(was);
  });

  it("puts a used one first", () => {
    expect(used(["a", "b", "c"], "c")).toEqual(["c", "a", "b"]);
  });

  it("keeps the list itself when it was first already", () => {
    const was = ["a", "b"];
    expect(used(was, "a")).toBe(was);
  });
});
