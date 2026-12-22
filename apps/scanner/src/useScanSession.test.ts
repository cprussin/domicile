import { describe, expect, it, mock } from "bun:test";
import { act, renderHook, waitFor } from "@testing-library/react";

import { fakeService, testScanner } from "./fake-scanner";
import { DOCUMENT_PRESET, PRESETS } from "./presets";
import type { ScannerService } from "./scanner-service";
import { Scanned } from "./scanner-service";
import { BusyKind, useScanSession } from "./useScanSession";

const renderSession = (service: ScannerService = fakeService()) => {
  const onPage = mock();
  const opened = testScanner();
  return {
    onPage,
    service,
    ...renderHook(() => useScanSession({ onPage, opened, service })),
  };
};

type Rendered = ReturnType<typeof renderSession>;

const preview = async ({ result }: Rendered) => {
  await act(() => result.current.takePreview());
  expect(result.current.preview).toBeDefined();
};

const DRAWN = { angle: 0, height: 20, id: 1, width: 20, x: 5, y: 5 };

describe(useScanSession, () => {
  it("previews what is on the glass", async () => {
    const rendered = renderSession();
    await preview(rendered);
    expect(rendered.result.current.boxes).toHaveLength(1);
    expect(rendered.result.current.selected?.angle).toBe(2);
    expect(rendered.result.current.busy.kind).toBe(BusyKind.Idle);
  });

  it("scans the box drawn, then looks for the next page anew", async () => {
    const rendered = renderSession();
    const { onPage, result, service } = rendered;
    await preview(rendered);
    act(() => {
      result.current.draw([DRAWN]);
    });
    expect(result.current.boxes).toEqual([DRAWN]);
    await act(async () => {
      expect(await result.current.scan()).toBe(true);
    });
    expect(onPage).toHaveBeenCalledTimes(1);
    expect(result.current.preview).toBeUndefined();
    expect(result.current.boxes).toEqual([]);
    expect(service.findThings).toHaveBeenCalledTimes(1);
  });

  it("keeps a custom area for the next page", async () => {
    const rendered = renderSession();
    const { result } = rendered;
    act(() => {
      result.current.change({ paper: "custom" });
    });
    expect(result.current.boxes).toMatchObject([{ height: 200, width: 200 }]);
    act(() => {
      result.current.draw([DRAWN]);
    });
    await preview(rendered);
    expect(result.current.boxes).toEqual([DRAWN]);
    await act(() => result.current.scan());
    expect(result.current.boxes).toEqual([DRAWN]);
  });

  it("puts the paper chosen on the preview", async () => {
    const rendered = renderSession();
    const { result } = rendered;
    await preview(rendered);
    act(() => {
      result.current.draw([DRAWN]);
    });
    act(() => {
      result.current.change({ paper: "a5" });
    });
    await waitFor(() => {
      expect(result.current.boxes).toMatchObject([{ width: 148 }]);
    });
  });

  it("finds the edges again", async () => {
    const rendered = renderSession();
    const { result } = rendered;
    await preview(rendered);
    act(() => {
      result.current.draw([DRAWN]);
    });
    act(() => {
      result.current.findAgain();
    });
    await waitFor(() => {
      expect(result.current.selected?.angle).toBe(2);
    });
  });

  it("says why a scan failed, and is ready for another", async () => {
    const { onPage, result } = renderSession(
      fakeService({
        scan: () => ({
          cancel: mock(),
          done: Promise.reject(new Error("no light")),
        }),
      }),
    );
    await act(async () => {
      expect(await result.current.scan()).toBe(false);
    });
    expect(result.current.failure).toMatchObject({
      detail: "no light",
      title: "Can't scan",
    });
    expect(result.current.busy.kind).toBe(BusyKind.Idle);
    expect(onPage).not.toHaveBeenCalled();
  });

  it("stops the scan under way", async () => {
    const { promise, resolve } = Promise.withResolvers<Scanned>();
    const cancel = mock(() => {
      resolve(Scanned.Canceled());
    });
    const { result } = renderSession(
      fakeService({ scan: () => ({ cancel, done: promise }) }),
    );
    let scanning: Promise<boolean> | undefined;
    act(() => {
      scanning = result.current.scan();
    });
    await waitFor(() => {
      expect(result.current.busy.kind).toBe(BusyKind.Scanning);
    });
    await act(async () => {
      // The scan starts once the scanner is set.
      await waitFor(() => {
        result.current.cancel();
        expect(cancel).toHaveBeenCalled();
      });
      expect(await scanning).toBe(false);
    });
  });

  it("starts no second scan during one", async () => {
    const { result, service } = renderSession();
    await act(async () => {
      await Promise.all([result.current.scan(), result.current.scan()]);
    });
    expect(service.scan).toHaveBeenCalledTimes(1);
  });

  it("tells a changed preset from an unchanged one", () => {
    const { result } = renderSession();
    expect(result.current.changed).toBe(false);
    act(() => {
      result.current.change({ brightness: 10 });
    });
    expect(result.current.changed).toBe(true);
    act(() => {
      result.current.choose(DOCUMENT_PRESET);
    });
    expect(result.current.changed).toBe(false);
    act(() => {
      result.current.choose(PRESETS[1] ?? DOCUMENT_PRESET);
    });
    expect(result.current.settings.dpi).toBe(600);
  });

  it("sets a driver's option at once and keeps it for scans", async () => {
    const { result, service } = renderSession();
    const option = testScanner().find(({ name }) => name === "test-picture");
    if (option === undefined) {
      throw new Error("The test scanner has no test picture");
    }
    act(() => {
      result.current.setDriver(option, { text: "Grid", type: "text" });
    });
    await waitFor(() => {
      expect(service.set).toHaveBeenCalledWith(option.option, {
        text: "Grid",
        type: "text",
      });
    });
    expect(result.current.settings.driver).toEqual({
      "test-picture": { text: "Grid", type: "text" },
    });
    act(() => {
      result.current.setDriverAutomatic(option);
    });
    expect(result.current.settings.driver).toEqual({});
    await waitFor(() => {
      expect(service.setAutomatic).toHaveBeenCalledWith(option.option);
    });
  });
});
