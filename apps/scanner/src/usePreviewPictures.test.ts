import { describe, expect, it, mock } from "bun:test";
import { renderHook, waitFor } from "@testing-library/react";

import { fakeService } from "./fake-scanner";
import type { ScannerService } from "./scanner-service";
import type { Settings } from "./settings";
import { DOCUMENT } from "./settings";
import { usePreviewPictures } from "./usePreviewPictures";

const BOX = { angle: 0, height: 100, id: 1, width: 100, x: 0, y: 0 };
const REGION = { height: 200, width: 200, x: 0, y: 0 };
const PREVIEW = {
  boxes: [BOX],
  dpi: 75,
  glass: REGION,
  page: { height: 590, path: "/pages/preview.png", width: 590 },
  region: REGION,
};

const renderPictures = (service: ScannerService, onFailure = mock()) => {
  const props = {
    boxes: [BOX],
    onFailure,
    preview: PREVIEW as typeof PREVIEW | undefined,
    service,
    settings: DOCUMENT as Settings,
  };
  return {
    props,
    ...renderHook(usePreviewPictures, { initialProps: props }),
  };
};

describe(usePreviewPictures, () => {
  it("makes each box's picture in its place, neither turned nor mirrored", async () => {
    const service = fakeService();
    const { props, rerender, result } = renderPictures(service);
    rerender({
      ...props,
      settings: { ...DOCUMENT, mirror: true, turns: "left" },
    });
    await waitFor(() => {
      expect(result.current.get(1)?.path).toBe("/pages/1.png");
    });
    expect(service.develop).toHaveBeenCalledWith(
      PREVIEW.page.path,
      expect.objectContaining({
        area: { angle: 0, height: 0.5, width: 0.5, x: 0, y: 0 },
        mirror: false,
        turns: "none",
      }),
      1200,
    );
  });

  it("remakes a picture as the settings change, and deletes the old one", async () => {
    const service = fakeService();
    const { props, rerender, result } = renderPictures(service);
    await waitFor(() => {
      expect(result.current.size).toBe(1);
    });
    rerender({ ...props, settings: { ...DOCUMENT, brightness: 20 } });
    await waitFor(() => {
      expect(result.current.get(1)?.path).toBe("/pages/2.png");
    });
    expect(service.remove).toHaveBeenCalledWith(["/pages/1.png"]);
  });

  it("remakes only the box that changed", async () => {
    const service = fakeService();
    const { props, rerender, result } = renderPictures(service);
    const other = { ...BOX, id: 2, x: 100 };
    rerender({ ...props, boxes: [BOX, other] });
    await waitFor(() => {
      expect(result.current.size).toBe(2);
    });
    rerender({ ...props, boxes: [BOX, { ...other, y: 50 }] });
    await waitFor(() => {
      expect(result.current.get(2)?.box.y).toBe(50);
    });
    expect(service.develop).toHaveBeenCalledTimes(3);
  });

  it("drops the pictures with the preview", async () => {
    const service = fakeService();
    const { props, rerender, result } = renderPictures(service);
    await waitFor(() => {
      expect(result.current.size).toBe(1);
    });
    rerender({ ...props, preview: undefined });
    expect(result.current.size).toBe(0);
    expect(service.remove).toHaveBeenCalledWith(["/pages/1.png"]);
  });

  it("tells why a picture can't be made", async () => {
    const onFailure = mock();
    renderPictures(
      fakeService({ develop: () => Promise.reject(new Error("full")) }),
      onFailure,
    );
    await waitFor(() => {
      expect(onFailure).toHaveBeenCalledTimes(1);
    });
  });
});
