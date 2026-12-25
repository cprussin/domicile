import { describe, expect, it } from "bun:test";

import { components } from "./components.ts";

describe("components", () => {
  it("is ready at once, so an app that waits for Widevine opens", async () => {
    expect(await components.whenReady()).toEqual([]);
  });

  it("lists none of its own, as the engine keeps Widevine", () => {
    expect(components.status()).toEqual({});
    expect(components.updatesEnabled).toBe(false);
  });
});
