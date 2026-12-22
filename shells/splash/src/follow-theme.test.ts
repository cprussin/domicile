import { describe, expect, it } from "bun:test";
import { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";

import { followTheme } from "./follow-theme";

describe(followTheme, () => {
  it("applies the desktop's theme now and on each change", () => {
    const fake = new FakeDesktop();
    fake.set({ theme: { current: "light" } });
    const stop = followTheme(fake.domicile);
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    fake.set({ theme: { current: "dark" } });
    expect(document.documentElement.getAttribute("data-theme")).toBeNull();
    stop();
  });
});
