import { afterEach, beforeEach, describe, expect, it, jest } from "bun:test";

import { act, renderHook } from "@testing-library/react";

import type { WebAgents } from "./host";
import { useWebAgents } from "./useWebAgents";

const NOBODY: WebAgents = { signedIn: [], status: undefined };

/** Reaches the next read, and lets it settle. */
const nextRead = async () => {
  await act(async () => {
    jest.advanceTimersByTime(3000);
    await Promise.resolve();
  });
};

describe(useWebAgents, () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it("says once that reading fails, until it works again", async () => {
    const state = { broken: true };
    const host = {
      retryWebAgents: () => Promise.resolve(),
      signOutWebAgent: () => Promise.resolve(),
      webAgents: () =>
        state.broken
          ? Promise.reject(new Error("the file is torn"))
          : Promise.resolve(NOBODY),
    };
    const said: string[] = [];
    const report = (title: string) => () => {
      said.push(title);
    };
    const { unmount } = renderHook(() => useWebAgents(host, report));
    await nextRead();
    await nextRead();
    expect(said).toEqual(["Couldn't read agents on the web"]);

    state.broken = false;
    await nextRead();
    state.broken = true;
    await nextRead();
    await nextRead();
    expect(said).toHaveLength(2);
    unmount();
  });
});
