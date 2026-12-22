import { describe, expect, it } from "bun:test";

import { fakeLocks } from "./fake-locks";
import { isFirstWindow } from "./first-window";

describe(isFirstWindow, () => {
  it("is so for the first window alone", async () => {
    const locks = fakeLocks();
    expect(await isFirstWindow(locks)).toBe(true);
    expect(await isFirstWindow(locks)).toBe(false);
  });

  it("fails when the browser refuses", async () => {
    const locks = {
      request: () => Promise.reject(new Error("refused")),
    } as unknown as LockManager;
    await expect(isFirstWindow(locks)).rejects.toThrow("refused");
  });
});
