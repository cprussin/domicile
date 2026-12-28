// domicile-desktop.com/v1/shells.json: the shell gallery, for Settings.

import { keptGallery } from "../../../shells/kept";

export const GET = async (): Promise<Response> =>
  Response.json(await keptGallery(), {
    // Settings reads it from a page of its own.
    headers: { "access-control-allow-origin": "*" },
  });
