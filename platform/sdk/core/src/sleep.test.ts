import { describe, expect, it, jest, spyOn } from "bun:test";

import { sleep } from "./sleep";

describe(sleep, () => {
  it("resolves after the time", async () => {
    jest.useFakeTimers();
    try {
      const { signal } = new AbortController();
      const slept = sleep(1000, signal);
      jest.advanceTimersByTime(1000);
      expect(await slept).toBeUndefined();
    } finally {
      jest.useRealTimers();
    }
  });

  it("resolves at once when aborted", async () => {
    const stopping = new AbortController();
    const slept = sleep(60_000, stopping.signal);
    stopping.abort();
    expect(await slept).toBeUndefined();
  });

  it("resolves at once for a signal aborted already", async () => {
    expect(await sleep(60_000, AbortSignal.abort())).toBeUndefined();
  });

  it("leaves nothing on the signal, which outlives every sleep", async () => {
    const { signal } = new AbortController();
    const added = spyOn(signal, "addEventListener");
    const removed = spyOn(signal, "removeEventListener");
    await sleep(0, signal);
    expect(added).toHaveBeenCalledTimes(1);
    expect(removed.mock.calls.map(([type, heard]) => [type, heard])).toEqual(
      added.mock.calls.map(([type, heard]) => [type, heard]),
    );
  });
});
