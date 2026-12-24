import type { Domicile } from "@domicile-desktop/sdk/desktop/desktop";
import { useEffect, useReducer, useRef, useState } from "react";

import { keepTree, keptTree } from "./kept-tree";
import { listedIdsOf } from "./listed-ids";
import { openTree } from "./load-tree";
import type { WindowState } from "./window-state";
import { UNDESCRIBED_SCREEN, WindowAction } from "./window-state";
import { windowsOn } from "./workspace";

/**
 * How long a new page waits for the windows of the tree the last one kept.
 * The host lists those still open within a moment, and never lists the rest.
 */
export const RETURN_MS = 5000;

/** How long the desk is still before it is kept, so a drag is kept once. */
export const STILL_MS = 250;

/**
 * Puts the windows still open where the last page had them, as the host lists
 * them, then keeps `state`'s tree for the next page. `act` runs an action on
 * the desk.
 */
export const useKeptTree = (
  domicile: Pick<Domicile, "browser" | "windows">,
  state: WindowState,
  act: (action: WindowAction) => void,
): void => {
  const [kept, setKept] = useState(keptTree);
  // How many of its windows are back, so each that comes lays it out again.
  const back = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setKept(undefined);
    }, RETURN_MS);
    return () => {
      clearTimeout(timer);
    };
  }, []);

  // The compositor may give a window its `list-windows` id after it opens,
  // which changes nothing the desk draws.
  const [listings, listed] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    if (kept === undefined) {
      return undefined;
    } else {
      const stops = [
        domicile.windows.on("change", listed),
        domicile.browser.on("change", listed),
      ];
      return () => {
        for (const stop of stops) {
          stop();
        }
      };
    }
  }, [domicile, kept]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `listings` counts changes to what `listedIn` reads
  useEffect(() => {
    if (kept !== undefined && state.focused !== UNDESCRIBED_SCREEN) {
      const { notOpen, tree } = openTree(state, listedIn(domicile), kept);
      const open =
        tree.scratchpad.length +
        tree.workspaces.flatMap(({ workspace }) => windowsOn(workspace)).length;
      if (open > back.current) {
        back.current = open;
        act(WindowAction.TreeLoaded(tree));
      }
      if (notOpen.length === 0) {
        setKept(undefined);
      }
    }
  }, [act, domicile, kept, listings, state]);

  useEffect(() => {
    if (kept === undefined && state.focused !== UNDESCRIBED_SCREEN) {
      const timer = setTimeout(() => {
        keepTree(state, listedIn(domicile));
      }, STILL_MS);
      return () => {
        clearTimeout(timer);
      };
    } else {
      return undefined;
    }
  }, [domicile, kept, state]);
};

const listedIn = (domicile: Pick<Domicile, "browser" | "windows">) =>
  listedIdsOf(domicile.windows.list, domicile.browser.windows ?? []);
