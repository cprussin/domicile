import type { Portals } from "@domicile-desktop/sdk/desktop/portals";

/** What draws a print dialog's document and its pages. */
export type PrintPortals = Pick<Portals, "drawPrint" | "printPage">;
