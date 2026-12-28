import { readGallery } from "@domicile-desktop/shell-gallery/gallery";
import type { GalleryIndex } from "@domicile-desktop/shell-gallery/gallery-index";
import { parseListings } from "@domicile-desktop/shell-gallery/listing";
import { parsePictures } from "@domicile-desktop/shell-gallery/pictures";
import type { Registry } from "@domicile-desktop/shell-gallery/registry";
import { npm } from "@domicile-desktop/shell-gallery/registry";

/**
 * The listings on main. The site is built from a release, and a shell is listed
 * or taken down between them.
 */
export const LISTINGS_URL =
  "https://raw.githubusercontent.com/cprussin/domicile/main/shells/gallery/shells.json";

/** The pictures on main, taken after a shell is listed. */
export const PICTURES_URL =
  "https://raw.githubusercontent.com/cprussin/domicile/main/docs/media/shell-gallery.json";

/**
 * The gallery as npm and the listings have it now. A failure throws, so
 * `keptGallery` goes on giving the last one.
 */
export const loadGallery = async (
  fetcher: typeof fetch = fetch,
  registry: Registry = npm(fetcher),
): Promise<GalleryIndex> => {
  const [listings, pictures] = await Promise.all([
    readJson(LISTINGS_URL, fetcher),
    readJson(PICTURES_URL, fetcher),
  ]);
  return readGallery(
    parseListings(listings),
    registry,
    parsePictures(pictures),
  );
};

const readJson = async (url: string, fetcher: typeof fetch) => {
  const response = await fetcher(url);
  if (response.ok) {
    return (await response.json()) as unknown;
  } else {
    throw new Error(`GitHub answered ${String(response.status)} for ${url}`);
  }
};
