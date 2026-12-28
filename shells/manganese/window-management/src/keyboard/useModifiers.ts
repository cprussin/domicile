import type { Domicile } from "@domicile-desktop/sdk/desktop/desktop";
import { useCallback, useEffect, useMemo, useState } from "react";

/**
 * The modifiers the shell reacts to.
 *
 * Holding Meta gives the pointer to the shell so it can drag windows, like
 * sway's `floating_modifier`. Shift turns the drag into a resize.
 */
export type Modifiers = {
  meta: boolean;
  shift: boolean;
};

/** Which modifiers are down. */
type Down = Modifiers & { alt: boolean; ctrl: boolean };

/** No modifiers held. */
const NONE: Down = { alt: false, ctrl: false, meta: false, shift: false };

/**
 * Held modifiers, and whether their Shift is spent.
 *
 * One state value so `spent` always refers to the Shift in `down`.
 */
type Held = {
  down: Down;
  /**
   * Whether the Shift in `down` was part of a chord the desktop handled.
   *
   * Cleared on Shift release: the user pressed it for the chord, not to
   * resize, so it doesn't count until pressed again.
   */
  spent: boolean;
};

/** Initial state. */
const NOTHING_HELD: Held = { down: NONE, spent: false };

type HeldModifiers = {
  modifiers: Modifiers;
  /** Whether any modifier is down, a spent Shift too. */
  anyHeld: boolean;
  /** Mark the held Shift as used by a chord the desktop handled. */
  spendShift: () => void;
};

/**
 * The modifiers the shell should act on.
 *
 * - The engine reports them, whichever window has the keyboard. This page's own
 *   key events are only those typed into the page itself.
 * - After Meta+Shift+Tab floats a window, the still-held Shift would start a
 *   resize. The chord calls {@link HeldModifiers.spendShift} to ignore it until
 *   it is pressed again.
 */
export const useModifiers = (
  domicile: Pick<Domicile, "keyboard">,
): HeldModifiers => {
  const [held, setHeld] = useState(NOTHING_HELD);

  // Keep the same object when nothing changed, to avoid a re-render per
  // keystroke.
  const settle = useCallback((after: (last: Down) => Down) => {
    setHeld((last) => {
      const next = after(last.down);
      return same(last.down, next)
        ? last
        : { down: next, spent: last.spent && next.shift };
    });
  }, []);

  // Spend only a Shift that is held: marking one spent after its release would
  // swallow the next press.
  const spendShift = useCallback(() => {
    setHeld((last) => ({ ...last, spent: last.down.shift }));
  }, []);

  useEffect(() => {
    const { keyboard } = domicile;
    return keyboard.on("modifierschange", () => {
      settle(() => keyboard.modifiers ?? NONE);
    });
  }, [domicile, settle]);

  // The engine misses key releases while another window of the host has the
  // keyboard (a nested desktop), which would leave Meta stuck. So blur
  // releases everything, and pointer events, which carry modifier state,
  // correct it. Capture phase, so nothing under the pointer can stop them.
  useEffect(() => {
    const released = () => {
      settle(() => NONE);
    };
    const pointed = (event: PointerEvent) => {
      settle(() => heldAt(event));
    };
    window.addEventListener("blur", released);
    document.addEventListener("pointermove", pointed, { capture: true });
    document.addEventListener("pointerdown", pointed, { capture: true });
    return () => {
      window.removeEventListener("blur", released);
      document.removeEventListener("pointermove", pointed, { capture: true });
      document.removeEventListener("pointerdown", pointed, { capture: true });
    };
  }, [settle]);

  return useMemo(
    () => ({
      anyHeld:
        held.down.alt || held.down.ctrl || held.down.meta || held.down.shift,
      modifiers: {
        meta: held.down.meta,
        shift: held.down.shift && !held.spent,
      },
      spendShift,
    }),
    [held, spendShift],
  );
};

/** The modifiers `event` says are down. */
const heldAt = (event: PointerEvent): Down => ({
  alt: event.altKey,
  ctrl: event.ctrlKey,
  meta: event.metaKey,
  shift: event.shiftKey,
});

/** Whether two modifier states are equal. */
const same = (held: Down, next: Down): boolean =>
  held.alt === next.alt &&
  held.ctrl === next.ctrl &&
  held.meta === next.meta &&
  held.shift === next.shift;
