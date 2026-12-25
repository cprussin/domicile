// The desk's browser windows, and the views pages open over them.

import type { Domicile } from "@domicile-desktop/sdk/desktop/desktop";
import { useDomicile } from "@domicile-desktop/sdk-react/domicile-provider";
import { useCallback, useSyncExternalStore } from "react";

/** `undefined` until the engine first lists them. */
export const useBrowserWindows = () =>
  useBrowserList((domicile) => domicile.browser.windows);

/** Popups and the like, each over its `parent`. */
export const useBrowserViews = () =>
  useBrowserList((domicile) => domicile.browser.views) ?? [];

const useBrowserList = <T>(
  read: (domicile: Pick<Domicile, "browser">) => T,
): T => {
  const domicile = useDomicile();
  const subscribe = useCallback(
    (onChange: () => void) => domicile.browser.on("change", onChange),
    [domicile],
  );
  return useSyncExternalStore(subscribe, () => read(domicile));
};
