import { describe, expect, it, mock } from "bun:test";
import { renderHook, waitFor } from "@testing-library/react";

import { fakeService } from "./fake-scanner";
import { useLargePicture } from "./PageView";

const PAGE = {
  dpi: 300,
  height: 3300,
  id: "a",
  path: "/pages/a.png",
  turned: 0,
  width: 2550,
} as const;

describe(useLargePicture, () => {
  it("keeps its picture as the view around it is drawn again", async () => {
    const maker = fakeService();
    const props = { maker, onFailure: mock(), page: PAGE };
    const { rerender, result } = renderHook(useLargePicture, {
      initialProps: props,
    });
    await waitFor(() => {
      expect(result.current).toBeDefined();
    });
    const picture = result.current;
    rerender({ ...props, onFailure: mock() });
    expect(result.current).toBe(picture);
    expect(maker.develop).toHaveBeenCalledTimes(1);
    expect(maker.remove).not.toHaveBeenCalled();
  });

  it("tells of a picture that can't be made", async () => {
    const maker = fakeService({
      develop: () => Promise.reject(new Error("full")),
    });
    const onFailure = mock();
    renderHook(useLargePicture, {
      initialProps: { maker, onFailure, page: PAGE },
    });
    await waitFor(() => {
      expect(onFailure).toHaveBeenCalledTimes(1);
    });
  });
});
