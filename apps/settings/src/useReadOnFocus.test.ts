import { describe, expect, it, mock } from "bun:test";
import { act, renderHook } from "@testing-library/react";

import { useReadOnFocus } from "./useReadOnFocus";

describe("useReadOnFocus", () => {
  it("reads at first, and again as the window gains focus", () => {
    const read = mock();
    const { unmount } = renderHook(() => {
      useReadOnFocus(read);
    });
    expect(read).toHaveBeenCalledTimes(1);

    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(read).toHaveBeenCalledTimes(2);

    unmount();
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(read).toHaveBeenCalledTimes(2);
  });
});
