import type { GalleryIndex } from "@domicile-desktop/shell-gallery/gallery-index";
import { useCallback, useEffect, useState } from "react";

import type { Gallery } from "./gallery";

/** The shell gallery once read, or why it couldn't be. */
export const useGallery = (read: Gallery) => {
  const [index, setIndex] = useState<GalleryIndex | undefined>(undefined);
  const [failure, setFailure] = useState<unknown>(undefined);
  const reload = useCallback(() => {
    setFailure(undefined);
    read().then(setIndex, setFailure);
  }, [read]);
  useEffect(reload, [reload]);
  return { failure, index, reload };
};
