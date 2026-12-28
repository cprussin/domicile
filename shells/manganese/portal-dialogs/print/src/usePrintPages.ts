import { logger } from "@domicile-desktop/sdk/logger";
import type { DrawnPrint, PrintOptions } from "@domicile-desktop/sdk/portal";
import { PrintPreview } from "@domicile-desktop/sdk/portal";
import { SystemErrorKind } from "@domicile-desktop/sdk/system";
import { useEffect, useState } from "react";
import type { PrintPortals } from "./print-portals";

const log = logger("dialogs");

export enum PagesKind {
  /** The dialog cannot show the document. */
  None,
  /** The first drawing, or another after one failed. */
  Drawing,
  Drawn,
  Failed,
}

const Pages = {
  Drawing: () => ({ kind: PagesKind.Drawing as const }),
  /** `stale` while it is drawn again for other options. */
  Drawn: (print: DrawnPrint, stale: boolean) => ({
    kind: PagesKind.Drawn as const,
    print,
    stale,
  }),
  Failed: () => ({ kind: PagesKind.Failed as const }),
  None: () => ({ kind: PagesKind.None as const }),
};

export type Pages = ReturnType<(typeof Pages)[keyof typeof Pages]>;

/**
 * The document of print dialog `dialog`, drawn as `options` print it. Drawn
 * again when they change its paper or layout and `preview` can redraw it.
 */
export const usePrintPages = (
  dialog: number,
  preview: PrintPreview | undefined,
  options: PrintOptions,
  portals: PrintPortals,
): Pages => {
  // The last answer, with the layout it was asked for.
  const [answered, setAnswered] = useState<
    { layout: string; print: DrawnPrint | undefined } | undefined
  >(undefined);
  const drawable = preview !== undefined && preview !== PrintPreview.Offered;
  // No option redraws a finished document.
  const [first] = useState(options);
  const { media, orientation } =
    preview === PrintPreview.Live ? options : first;
  const layout = JSON.stringify([media, orientation]);
  useEffect(() => {
    let current = true;
    if (drawable) {
      portals
        .drawPrint(dialog, { ...PLAIN, media, orientation })
        .then((drawn) => {
          if (current) {
            drawn.match({
              Err: (error) => {
                // The dialog closed, or another page asked.
                if (error.kind !== SystemErrorKind.Canceled) {
                  log.error("a print's pages could not be drawn", error);
                  setAnswered({ layout, print: undefined });
                }
              },
              Ok: (print) => {
                setAnswered({ layout, print });
              },
            });
          }
        })
        .catch((error: unknown) => {
          log.error("drawing a print's pages broke", error);
        });
    }
    return () => {
      current = false;
    };
  }, [dialog, drawable, layout, media, orientation, portals]);
  if (!drawable) {
    return Pages.None();
  } else if (answered?.print !== undefined) {
    return Pages.Drawn(answered.print, answered.layout !== layout);
  } else if (answered?.layout === layout) {
    return Pages.Failed();
  } else {
    return Pages.Drawing();
  }
};

/** What a drawing leaves to the printer. */
const PLAIN: PrintOptions = {
  colorMode: undefined,
  copies: 1,
  media: undefined,
  orientation: undefined,
  pages: [],
  quality: undefined,
  sides: undefined,
};
