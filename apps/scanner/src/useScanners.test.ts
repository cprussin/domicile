import { describe, expect, it } from "bun:test";
import { act, renderHook, waitFor } from "@testing-library/react";

import { fakeService, fakeStorage } from "./fake-scanner";
import type { ScannerService } from "./scanner-service";
import { storeIn } from "./store";
import { ScannersKind, useScanners } from "./useScanners";

const DEVICE = { kind: "scanner", model: "V600", name: "e:1", vendor: "Epson" };

const renderScanners = (service: ScannerService, last?: typeof DEVICE) => {
  const store = storeIn(fakeStorage(), true);
  if (last !== undefined) {
    store.scanner.write(last);
  }
  return { store, ...renderHook(() => useScanners(service, store)) };
};

describe(useScanners, () => {
  it("lists the scanners, then opens the one chosen and remembers it", async () => {
    const service = fakeService();
    const { result, store } = renderScanners(service);
    await waitFor(() => {
      expect(result.current.scanners).toMatchObject({
        devices: [{ model: "ET-3760" }],
        kind: ScannersKind.Choosing,
      });
    });
    act(() => {
      result.current.open(DEVICE);
    });
    await waitFor(() => {
      expect(result.current.scanners.kind).toBe(ScannersKind.Open);
    });
    expect(store.scanner.read()).toEqual(DEVICE);
  });

  it("opens the scanner used last without looking", async () => {
    const service = fakeService();
    const { result } = renderScanners(service, DEVICE);
    await waitFor(() => {
      expect(result.current.scanners).toMatchObject({
        device: DEVICE,
        kind: ScannersKind.Open,
      });
    });
    expect(service.devices).not.toHaveBeenCalled();
  });

  it("lists the others when the last one is gone", async () => {
    const service = fakeService({
      open: () => Promise.reject(new Error("gone")),
    });
    const { result } = renderScanners(service, DEVICE);
    await waitFor(() => {
      expect(result.current.scanners).toMatchObject({
        devices: [{ model: "ET-3760" }],
        failure: undefined,
      });
    });
  });

  it("says why a scanner chosen won't open", async () => {
    const service = fakeService({
      open: () => Promise.reject(new Error("gone")),
    });
    const { result } = renderScanners(service);
    act(() => {
      result.current.open(DEVICE);
    });
    await waitFor(() => {
      expect(result.current.scanners).toMatchObject({
        failure: { detail: "gone", title: "Can't open this scanner" },
      });
    });
  });
});
