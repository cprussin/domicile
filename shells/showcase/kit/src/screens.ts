import { useDisplays } from "@domicile-desktop/sdk-react/displays";
import { useMemo } from "react";

import type { Screen } from "./floating";

/** The desk's screens in the page's pixels, none until it has any. */
export const useScreens = (): readonly Screen[] => {
  const displays = useDisplays();
  return useMemo(
    () =>
      (displays ?? []).map(({ height, name, width, x, y }) => ({
        height,
        name,
        width,
        x,
        y,
      })),
    [displays],
  );
};
