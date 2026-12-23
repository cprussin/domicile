// Reads colors off the preview as the levels see them: made to the settings,
// but for the tones set by hand.

import type { Box, Point } from "./boxes";
import type { PageFiles } from "./page-files";
import type { Preview } from "./scan-job";
import type { Histogram, ScannerService } from "./scanner-service";
import type { Settings } from "./settings";
import { DOCUMENT } from "./settings";
import type { Color } from "./tone-picker";
import { previewRecipe } from "./usePreviewPictures";

/** What a click on the preview needs to read a color there. */
export type SpotReader = {
  files: PageFiles;
  preview: Preview;
  /** Reads a spot's color, from a picture's bytes. */
  readColor: (bytes: Uint8Array, spot: Point) => Promise<Color>;
  service: Pick<ScannerService, "develop" | "remove">;
  settings: Settings;
};

/** The color at `spot`, given in shares of `box`. */
export const spotColor = async (
  { files, preview, readColor, service, settings }: SpotReader,
  box: Box,
  spot: Point,
): Promise<Color> => {
  const { page } = await service.develop(
    preview.page.path,
    previewRecipe({ ...settings, ...BY_HAND }, preview, box),
    LONGEST,
  );
  try {
    const bytes = (await files.read(page.path)).match({
      Err: (error) => {
        throw new Error("The picture can't be read", { cause: error });
      },
      Ok: (read) => read,
    });
    return await readColor(new Uint8Array(bytes), spot);
  } finally {
    await service.remove([page.path]);
  }
};

/** How many pixels in `box` have each tone. */
export const tonesIn = async (
  { preview, service, settings }: SpotReader,
  box: Box,
): Promise<Histogram> => {
  const { histogram, page } = await service.develop(
    preview.page.path,
    previewRecipe({ ...settings, ...BY_HAND }, preview, box),
    LONGEST,
  );
  await service.remove([page.path]);
  return histogram;
};

/** The most pixels a side of the picture a color is read from. */
const LONGEST = 1200;

/** The tones set by hand, as if none were. */
const BY_HAND: Partial<Settings> = {
  brightness: 0,
  colors: "color",
  contrast: 0,
  hue: 0,
  levels: DOCUMENT.levels,
  saturation: 0,
  sharpen: 0,
};
