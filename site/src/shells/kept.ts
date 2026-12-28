import { unstable_cache } from "next/cache";
import { connection } from "next/server";

import { loadGallery } from "./load";

/** Checks npm and the listings again after ten minutes, and keeps the last one if that fails. */
const kept = unstable_cache(() => loadGallery(), ["shell-gallery"], {
  revalidate: 600,
});

/** The gallery for a request. The site's build waits here, so it reaches neither GitHub nor npm. */
export const keptGallery = async () => {
  await connection();
  return kept();
};
