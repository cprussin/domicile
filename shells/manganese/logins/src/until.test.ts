import { describe, expect, it } from "bun:test";

import { until } from "./until";

/** Something to watch, and how many watch it. */
const source = () => {
  const watchers = new Set<() => void>();
  return {
    change: () => {
      for (const changed of watchers) {
        changed();
      }
    },
    watch: (changed: () => void) => {
      watchers.add(changed);
      return () => {
        watchers.delete(changed);
      };
    },
    watchers,
  };
};

describe(until, () => {
  it("resolves at once when it holds already", async () => {
    const { watch, watchers } = source();

    await until(watch, () => true, new AbortController().signal);

    expect(watchers.size).toBe(0);
  });

  it("resolves on the change that makes it hold, then stops watching", async () => {
    const { change, watch, watchers } = source();
    let count = 0;
    const waited = until(
      watch,
      () => count === 2,
      new AbortController().signal,
    );

    count = 1;
    change();
    expect(watchers.size).toBe(1);
    count = 2;
    change();
    await waited;

    expect(watchers.size).toBe(0);
  });

  it("stops watching when called off", () => {
    const { watch, watchers } = source();
    const off = new AbortController();
    void until(watch, () => false, off.signal);

    off.abort();

    expect(watchers.size).toBe(0);
  });
});
