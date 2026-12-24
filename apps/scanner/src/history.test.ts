import { describe, expect, it } from "bun:test";

import { done, newHistory, redone, undone } from "./history";

const CHANGED = done(done(newHistory("a"), "b"), "c");

describe("history", () => {
  it("goes back and forth", () => {
    expect(undone(CHANGED).now).toBe("b");
    expect(undone(undone(undone(CHANGED))).now).toBe("a");
    expect(redone(undone(undone(CHANGED))).now).toBe("b");
    expect(redone(CHANGED)).toBe(CHANGED);
  });

  it("forgets what was undone at the next change", () => {
    const changed = done(undone(CHANGED), "d");
    expect(redone(changed).now).toBe("d");
    expect(undone(changed).now).toBe("b");
  });

  it("keeps no change that changed nothing", () => {
    expect(done(CHANGED, "c")).toBe(CHANGED);
  });

  it("keeps the last hundred", () => {
    let long = newHistory(0);
    for (let change = 1; change <= 150; change += 1) {
      long = done(long, change);
    }
    expect(long.past).toHaveLength(100);
  });
});
