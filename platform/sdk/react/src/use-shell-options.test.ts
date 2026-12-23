import { describe, expect, it } from "bun:test";
import { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";
import { defineOptions, option } from "@domicile-desktop/sdk/options";
import { act, renderHook } from "@testing-library/react";

import { useShellOptions } from "./use-shell-options";

const OPTIONS = defineOptions({
  clock: { format: option.choice("Clock format", ["24h", "12h"], "24h") },
});

describe("useShellOptions", () => {
  it("is the defaults while the config sets none", () => {
    const fake = new FakeDesktop();

    const { result } = renderHook(() =>
      useShellOptions(fake.domicile, OPTIONS),
    );

    expect(result.current).toEqual({ clock: { format: "24h" } });
  });

  it("follows the config's values as they change", () => {
    const fake = new FakeDesktop();
    fake.set({ shell: { options: { clock: { format: "12h" } } } });

    const { result } = renderHook(() =>
      useShellOptions(fake.domicile, OPTIONS),
    );
    expect(result.current).toEqual({ clock: { format: "12h" } });

    act(() => {
      fake.set({ shell: { options: {} } });
    });
    expect(result.current).toEqual({ clock: { format: "24h" } });
  });
});
