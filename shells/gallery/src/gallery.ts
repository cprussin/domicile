// Checks every shell in the gallery against npm, and writes the index its
// pages show.

import type { CheckedShell } from "./check-shell";
import { checkShell } from "./check-shell";
import type { GalleryIndex } from "./gallery-index";
import type { Listing } from "./listing";
import { slugOf } from "./listing";
import type { Pictures } from "./pictures";
import { picturesOf } from "./pictures";
import type { Registry } from "./registry";

export const readGallery = async (
  listings: readonly Listing[],
  registry: Registry,
  pictures: Pictures,
): Promise<GalleryIndex> => {
  const checked = await Promise.all(
    listings
      .filter(({ takenDown }) => takenDown === undefined)
      .map(async (listing) => ({
        listing,
        ...(await checkShell(listing, registry)),
      })),
  );
  return {
    held: checked.flatMap(({ held, listing }) =>
      held === undefined ? [] : [{ ...named(listing), ...held }],
    ),
    shells: checked.flatMap((shell) => shown(shell, pictures)),
    takenDown: listings.flatMap((listing) =>
      listing.takenDown === undefined
        ? []
        : [{ ...named(listing), why: listing.takenDown }],
    ),
  };
};

const named = ({ name, package: pkg }: Pick<Listing, "name" | "package">) => ({
  name,
  package: pkg,
  slug: slugOf(name),
});

const shown = (
  {
    listing: { about, layouts, read, repository, ...listing },
    version,
  }: CheckedShell & { listing: Listing },
  pictures: Pictures,
): GalleryIndex["shells"] =>
  version === undefined
    ? []
    : [
        {
          ...named(listing),
          about,
          layouts,
          pictures: picturesOf(listing.package, pictures),
          read,
          repository,
          ...version,
        },
      ];
