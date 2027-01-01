// The screenshot dialog over a desk that spans a laptop's screen and a
// monitor, as one page for the desk does.

import { ScreenshotDialog } from "@domicile-desktop/manganese-portal-dialog-screenshot";

type Props = { height: number; width: number };

export const ScreenshotAreaScene = ({ height, width }: Props) => (
  <ScreenshotDialog
    answer={() => undefined}
    apps={() => {
      throw new Error("the desk has no application's window");
    }}
    asker={undefined}
    body={{
      desk: { position: [0, 0], size: [width, height] },
      frame: FRAME,
      height,
      monitors: [],
      width,
      windows: [],
    }}
    browserWindows={[]}
    pageIcon={() => undefined}
    presence={{ onOpenChangeComplete: () => undefined, open: true }}
    previewWindow={() => {
      throw new Error("the desk has no window to preview");
    }}
    screen={undefined}
    shownWindows={() => []}
  />
);

/** Stripes, on which a shift shows. */
const FRAME = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg"><defs><pattern height="8" id="p" patternUnits="userSpaceOnUse" width="8"><rect fill="#fff" height="8" width="8"/><rect fill="#225" height="4" width="4"/></pattern></defs><rect fill="url(#p)" height="100%" width="100%"/></svg>',
)}`;
