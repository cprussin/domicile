import { describe, expect, it } from "bun:test";
import { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";
import { act, fireEvent, renderHook } from "@testing-library/react";

import { useModifiers } from "./useModifiers";

const HELD = { alt: false, ctrl: false, meta: true, shift: false };

/** A fake host whose modifiers a test sets. */
const client = () => {
  const fake = new FakeDesktop();
  return {
    domicile: fake.domicile,
    /** Set the held modifiers. */
    says: (held: typeof HELD) => {
      act(() => {
        fake.set({ keyboard: { modifiers: held } });
      });
    },
  };
};

describe("useModifiers", () => {
  it("follows what the engine reports", () => {
    const { domicile, says } = client();
    const { result } = renderHook(() => useModifiers(domicile));
    says(HELD);
    expect(result.current.modifiers).toEqual({ meta: true, shift: false });
    says({ ...HELD, meta: false });
    expect(result.current.modifiers).toEqual({ meta: false, shift: false });
  });

  it("lets go of everything when the desktop's window loses the keyboard", () => {
    // The engine hears no release while the host has the keyboard.
    const { domicile, says } = client();
    const { result } = renderHook(() => useModifiers(domicile));
    says(HELD);
    act(() => {
      window.dispatchEvent(new FocusEvent("blur"));
    });
    expect(result.current.modifiers).toEqual({ meta: false, shift: false });
  });

  it("reads what is held off the pointer as well as the keys", () => {
    // Pointer events carry modifier state, so they correct a missed release.
    const { domicile, says } = client();
    const { result } = renderHook(() => useModifiers(domicile));
    says(HELD);
    act(() => {
      fireEvent.pointerMove(document, { metaKey: false, shiftKey: false });
    });
    expect(result.current.modifiers).toEqual({ meta: false, shift: false });
  });

  it("says while any modifier is down, a spent Shift too", () => {
    const { domicile, says } = client();
    const { result } = renderHook(() => useModifiers(domicile));
    const none = { ...HELD, meta: false };
    expect(result.current.anyHeld).toBe(false);
    for (const flag of ["alt", "ctrl", "meta", "shift"]) {
      says({ ...none, [flag]: true });
      act(() => {
        result.current.spendShift();
      });
      expect(result.current.anyHeld).toBe(true);
      says(none);
      expect(result.current.anyHeld).toBe(false);
    }
  });
});
