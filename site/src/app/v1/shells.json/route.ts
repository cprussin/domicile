// domicile-desktop.com/v1/shells.json: the shell gallery, for Settings.

import { loadGallery } from "../../../shells/load";

/** Checks npm and the listings again after ten minutes. */
export const revalidate = 600;

export const GET = async (): Promise<Response> =>
  Response.json(await loadGallery(), {
    // Settings reads it from a page of its own.
    headers: { "access-control-allow-origin": "*" },
  });
