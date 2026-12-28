import { describe, expect, it } from "bun:test";

import { carriedIn, carries, carry } from "./drag";

const data = () => {
  const held = new Map<string, string>();
  return {
    getData: (type: string) => held.get(type) ?? "",
    setData: (type: string, value: string) => {
      held.set(type, value);
    },
    get types() {
      return [...held.keys()];
    },
  };
};

describe(carry, () => {
  it("carries files, and their paths as text for other apps", () => {
    const carried = { cut: true, paths: ["/f/a", "/f/b"] };
    const holder = data();
    expect(carries(holder)).toBe(false);
    expect(carriedIn(holder)).toBeUndefined();
    carry(holder, carried);
    expect(carries(holder)).toBe(true);
    expect(carriedIn(holder)).toEqual(carried);
    expect(holder.getData("text/plain")).toBe("/f/a\n/f/b");
  });
});
