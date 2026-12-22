import { describe, expect, it, mock } from "bun:test";
import { renderHook, waitFor } from "@testing-library/react";

import { scannerOption } from "./fake-scanner";
import { useScanButton } from "./useScanButton";

/** A scanner whose button reads each of `held` in turn, then the last. */
const watched = (held: readonly boolean[], watching = true) => {
  let reads = 0;
  const refresh = mock(() => {
    const on = held[Math.min(reads, held.length - 1)] ?? false;
    reads += 1;
    return Promise.resolve([
      scannerOption("scan", {
        kind: "switch",
        settable: false,
        value: { on, type: "switch" },
      }),
    ]);
  });
  const onPress = mock();
  const onFailure = mock();
  const hook = renderHook(() => {
    useScanButton({ every: 1, onFailure, onPress, refresh, watching });
  });
  return { ...hook, onFailure, onPress, refresh };
};

describe(useScanButton, () => {
  it("tells of each press once, however long it is held", async () => {
    const { onPress, refresh, unmount } = watched([
      false,
      true,
      true,
      false,
      true,
      false,
    ]);
    await waitFor(() => {
      expect(refresh.mock.calls.length).toBeGreaterThan(7);
    });
    unmount();
    expect(onPress).toHaveBeenCalledTimes(2);
  });

  it("does not take a button held before it looked for a press", async () => {
    const { onPress, refresh, unmount } = watched([true, true, false]);
    await waitFor(() => {
      expect(refresh.mock.calls.length).toBeGreaterThan(3);
    });
    unmount();
    expect(onPress).not.toHaveBeenCalled();
  });

  it("reads nothing while not watching", () => {
    expect(watched([true], false).refresh).not.toHaveBeenCalled();
  });

  it("stops at a scanner it can't read", async () => {
    const refresh = mock(() => Promise.reject(new Error("unplugged")));
    const onFailure = mock();
    renderHook(() => {
      useScanButton({
        every: 1,
        onFailure,
        onPress: mock(),
        refresh,
        watching: true,
      });
    });
    await waitFor(() => {
      expect(onFailure).toHaveBeenCalledTimes(1);
    });
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
