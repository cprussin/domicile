import type { GalleryIndex } from "@domicile-desktop/shell-gallery/gallery-index";
import { useCallback, useEffect, useState } from "react";

import type { Gallery } from "./gallery";

/**
 * The shell gallery once read, or why it couldn't be. Read again on focus, as a
 * shell in it may have been taken down since. The last one read stays when that
 * fails.
 */
export const useGallery = (read: Gallery) => {
  const [index, setIndex] = useState<GalleryIndex | undefined>(undefined);
  const [failure, setFailure] = useState<unknown>(undefined);
  const reload = useCallback(() => {
    setFailure(undefined);
    read().then(setIndex, setFailure);
  }, [read]);
  useEffect(() => {
    reload();
    window.addEventListener("focus", reload);
    return () => {
      window.removeEventListener("focus", reload);
    };
  }, [reload]);
  return { failure: index === undefined ? failure : undefined, index, reload };
};
