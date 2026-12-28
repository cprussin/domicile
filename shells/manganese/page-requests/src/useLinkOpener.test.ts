import { describe, expect, it } from "bun:test";
import { None, Some } from "@cprussin/option-result";
import {
  fakeDesktop,
  installedApp,
} from "@domicile-desktop/system-apps/fake-desktop";
import { renderHook, waitFor } from "@testing-library/react";

import { useLinkOpener } from "./useLinkOpener";

/** A desktop whose Zoom opens `zoommtg:x`. */
const desktop = () =>
  fakeDesktop({}, undefined, undefined, {
    installed: [installedApp("zoom.desktop", "Zoom")],
    linkOpeners: { "zoommtg:x": "zoom.desktop" },
  });

describe("useLinkOpener", () => {
  it("is unknown until read", () => {
    const { result } = renderHook(() => useLinkOpener(desktop(), "zoommtg:x"));

    expect(result.current).toBeUndefined();
  });

  it("names the application that opens the link", async () => {
    const { result } = renderHook(() => useLinkOpener(desktop(), "zoommtg:x"));

    await waitFor(() => {
      expect(result.current?.map(({ name }) => name)).toStrictEqual(
        Some("Zoom"),
      );
    });
  });

  it("finds none when nothing opens the link", async () => {
    const { result } = renderHook(() => useLinkOpener(desktop(), "nothing:x"));

    await waitFor(() => {
      expect(result.current).toStrictEqual(None());
    });
  });

  it("reads nothing without a link", () => {
    const { result } = renderHook(() => useLinkOpener(desktop(), undefined));

    expect(result.current).toBeUndefined();
  });
});
