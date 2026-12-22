import type { ReactNode, RefCallback } from "react";
import { createContext, useCallback, useContext, useState } from "react";
import { PopupScene } from "../PopupScene/PopupScene";
import "../stylesheet";

/** A box in page pixels. */
export type Box = { height: number; width: number; x: number; y: number };

type Props = {
  /** The box popups inside stay within, such as a window's frame. */
  box: Box | undefined;
  children: ReactNode;
};

/**
 * Keeps every popup opened inside it within `box`: tooltips, popovers, menus
 * and lists. A shell wraps each window in one, so a popup never spans two
 * windows. Outside any, a popup stays on its trigger's `<Screen>` region.
 *
 * The innermost one wins. A popup passed `spansWindows` leaves it for its
 * trigger's screen.
 *
 * Popups inside close when `box` moves or resizes, since what they point at
 * moved with it. See `PopupScene`.
 */
export const PopupBoundary = ({ box, children }: Props) => (
  <PopupScene scene={JSON.stringify(box ?? null)}>
    <Bounds value={box}>{children}</Bounds>
  </PopupScene>
);

const Bounds = createContext<Box | undefined>(undefined);

/**
 * Gives `children` where the popup they draw stays: the nearest
 * `PopupBoundary`, else `screen`, else `undefined` for the viewport.
 * `spansWindows` skips the `PopupBoundary`.
 *
 * Goes inside the popup's portal, which draws nothing while the popup is
 * closed. A desk has dozens of closed popups, and each would render whenever
 * its window moved if it read the box itself.
 */
export const WithinBoundary = ({
  children,
  screen,
  spansWindows = false,
}: {
  children: (boundary: Box | Element | undefined) => ReactNode;
  /** The trigger's `<Screen>` region, from `useTriggerScreen`. */
  screen?: Element | undefined;
  spansWindows?: boolean | undefined;
}) => {
  const box = useContext(Bounds);
  return children(box === undefined || spansWindows ? screen : box);
};

/**
 * The `<Screen>` region of the trigger given to `attach`, from a ref or from
 * whichever trigger opened the popup.
 */
export const useTriggerScreen = (): {
  attach: (trigger: Element | null) => void;
  screen: Element | undefined;
} => {
  const [screen, setScreen] = useState<Element | undefined>(undefined);
  const attach = useCallback<RefCallback<Element>>((trigger) => {
    setScreen(trigger?.closest("[data-screen]") ?? undefined);
  }, []);
  return { attach, screen };
};
