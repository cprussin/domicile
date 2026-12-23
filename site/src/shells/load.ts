import { readGallery } from "@domicile-desktop/shell-gallery/gallery";
import type { GalleryIndex } from "@domicile-desktop/shell-gallery/gallery-index";
import { parseListings } from "@domicile-desktop/shell-gallery/listing";
import type { Registry } from "@domicile-desktop/shell-gallery/registry";
import { npm } from "@domicile-desktop/shell-gallery/registry";

/**
 * The listings on main. The site is built from a release, and a shell is listed
 * or taken down between them.
 */
export const LISTINGS_URL =
  "https://raw.githubusercontent.com/cprussin/domicile/main/shells/gallery/shells.json";

/**
 * The gallery as npm and the listings have it now. A failure throws, so Next
 * goes on serving the last one.
 */
export const loadGallery = async (
  fetcher: typeof fetch = fetch,
  registry: Registry = npm(fetcher),
): Promise<GalleryIndex> => {
  const response = await fetcher(LISTINGS_URL);
  if (response.ok) {
    return readGallery(parseListings(await response.json()), registry);
  } else {
    throw new Error(
      `GitHub answered ${String(response.status)} for the shell listings`,
    );
  }
};
