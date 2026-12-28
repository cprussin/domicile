// The shell gallery, as the site serves it.

import type { GalleryIndex } from "@domicile-desktop/shell-gallery/gallery-index";
import { indexSchema } from "@domicile-desktop/shell-gallery/gallery-index";

export type Gallery = () => Promise<GalleryIndex>;

export const siteGallery = async (
  fetcher: typeof fetch = fetch,
): Promise<GalleryIndex> => {
  const response = await fetcher("https://domicile-desktop.com/v1/shells.json");
  if (response.ok) {
    return indexSchema.parse(await response.json());
  } else {
    throw new Error(`domicile-desktop.com answered ${String(response.status)}`);
  }
};
