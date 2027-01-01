import { describe, expect, it } from "bun:test";
import { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";
import { act, renderHook } from "@testing-library/react";

import {
  useAgentsOpenedWindows,
  useCaptured,
  useDiscarded,
  useDiscardedWindows,
} from "./useListedBrowserWindows";
import { browserWindowId } from "./window";

describe("useCaptured", () => {
  it("follows the engine's capture of a browser window's page", () => {
    const fake = new FakeDesktop();
    fake.domicile.browser.open("https://example.com");
    const { result } = renderHook(() => useCaptured(fake.domicile, "1"));
    expect(result.current).toBe(false);

    act(() => {
      fake.changeBrowser("1", { isCaptured: true });
    });
    expect(result.current).toBe(true);

    act(() => {
      fake.changeBrowser("1", { isCaptured: false });
    });
    expect(result.current).toBe(false);
  });

  it("is false for an app window, which the engine does not capture", () => {
    const fake = new FakeDesktop();
    fake.domicile.browser.open("https://example.com");
    fake.changeBrowser("1", { isCaptured: true });

    const { result } = renderHook(() => useCaptured(fake.domicile, undefined));

    expect(result.current).toBe(false);
  });
});

describe("useDiscarded", () => {
  // A hidden tab's card draws no picture of a discarded page, which would
  // load it again.
  it("follows the engine unloading a browser window's page", () => {
    const fake = new FakeDesktop();
    fake.domicile.browser.open("https://example.com");
    const { result } = renderHook(() => useDiscarded(fake.domicile, "1"));
    expect(result.current).toBe(false);

    act(() => {
      fake.changeBrowser("1", { isDiscarded: true });
    });
    expect(result.current).toBe(true);

    act(() => {
      fake.changeBrowser("1", { isDiscarded: false });
    });
    expect(result.current).toBe(false);
  });
});

describe("useDiscardedWindows", () => {
  it("lists the browser windows whose pages the engine unloaded", () => {
    const fake = new FakeDesktop();
    fake.openBrowser("https://example.com");
    fake.openBrowser("https://example.org");
    const { result } = renderHook(() => useDiscardedWindows(fake.domicile));
    expect([...result.current]).toStrictEqual([]);

    act(() => {
      fake.changeBrowser("2", { isDiscarded: true });
    });
    expect([...result.current]).toStrictEqual([browserWindowId("2")]);
  });
});

describe("useAgentsOpenedWindows", () => {
  it("lists the browser windows an agent opened, not the user's", () => {
    const fake = new FakeDesktop();
    fake.openBrowser("https://example.com", { agent: "agent-3" });
    fake.openBrowser("https://example.org");

    const { result } = renderHook(() => useAgentsOpenedWindows(fake.domicile));

    expect([...result.current]).toStrictEqual([browserWindowId("1")]);
  });

  it("lists the windows their pages opened, and the ones those opened", () => {
    const fake = new FakeDesktop();
    fake.openBrowser("https://example.com", { agent: "agent-3" });
    fake.openBrowser("https://example.org");
    fake.openBrowser("https://example.com/popup", { opener: "1" });
    fake.openBrowser("https://example.com/popup/2", { opener: "3" });
    fake.openBrowser("https://example.org/popup", { opener: "2" });

    const { result } = renderHook(() => useAgentsOpenedWindows(fake.domicile));

    expect([...result.current]).toStrictEqual(
      ["1", "3", "4"].map(browserWindowId),
    );
  });
});
