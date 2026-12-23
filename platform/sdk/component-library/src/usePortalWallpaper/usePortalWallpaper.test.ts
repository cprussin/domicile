import { describe, expect, it } from "bun:test";
import { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";
import { act, renderHook } from "@testing-library/react";

import { usePortalWallpaper } from "./usePortalWallpaper";

describe("usePortalWallpaper", () => {
  it("is nothing set until the desktop says", () => {
    const fake = new FakeDesktop();
    const { result } = renderHook(() => usePortalWallpaper(fake.domicile));

    expect(result.current).toEqual({
      background: undefined,
      lockscreen: undefined,
    });
  });

  it("is the pictures the desktop pushed", () => {
    const fake = new FakeDesktop();
    const { result } = renderHook(() => usePortalWallpaper(fake.domicile));
    act(() => {
      fake.set({
        portals: {
          wallpaper: {
            background: undefined,
            lockscreen: "/state/lockscreen-1.png",
          },
        },
      });
    });

    expect(result.current).toEqual({
      background: undefined,
      lockscreen: "/state/lockscreen-1.png",
    });
  });
});
