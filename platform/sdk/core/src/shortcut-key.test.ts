import { describe, expect, it } from "bun:test";

import { shortcutKey } from "./shortcut-key";

describe(shortcutKey, () => {
  it("is what a Latin layout types, whichever key it is on", () => {
    expect(shortcutKey({ code: "KeyP", key: "l" })).toBe("l");
    expect(shortcutKey({ code: "KeyR", key: "ı" })).toBe("ı");
    expect(shortcutKey({ code: "Digit5", key: "(" })).toBe("(");
    expect(shortcutKey({ code: "ArrowLeft", key: "ArrowLeft" })).toBe(
      "ArrowLeft",
    );
  });

  it("is the letter on a US keyboard's key where the layout's is not Latin", () => {
    expect(shortcutKey({ code: "KeyL", key: "д" })).toBe("l");
    expect(shortcutKey({ code: "KeyL", key: "Д" })).toBe("l");
    expect(shortcutKey({ code: "KeyF", key: "φ" })).toBe("f");
    // Arabic's lam-alef is two characters on one key.
    expect(shortcutKey({ code: "KeyB", key: "لا" })).toBe("b");
    // Russian's `х`, on a key a US keyboard has no letter on.
    expect(shortcutKey({ code: "BracketLeft", key: "х" })).toBe("х");
  });

  it("is the digit on a number key that types another letter or digit", () => {
    expect(shortcutKey({ code: "Digit0", key: "à" })).toBe("0");
    expect(shortcutKey({ code: "Digit1", key: "۱" })).toBe("1");
  });
});
