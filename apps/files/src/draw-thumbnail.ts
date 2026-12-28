// Draws a file small, for its thumbnail.

/** The longest side of a thumbnail, in pixels, as the files service takes it. */
const LONGEST_SIDE = 256;

/** See `thumbnailsFrom`. */
export const drawThumbnail = async (
  file: Blob,
): Promise<string | undefined> => {
  const picture = await decoded(file);
  if (picture === undefined) {
    return undefined;
  } else {
    try {
      return shrunk(picture, picture.width, picture.height);
    } finally {
      picture.close();
    }
  }
};

/** What `video` shows now, as `drawThumbnail` draws. */
export const drawFrame = (video: HTMLVideoElement): string | undefined =>
  shrunk(video, video.videoWidth, video.videoHeight);

/** `file` as a picture, or `undefined` when it is none the browser knows. */
const decoded = async (file: Blob): Promise<ImageBitmap | undefined> => {
  try {
    return await createImageBitmap(file);
  } catch (error) {
    if (error instanceof DOMException && error.name === "InvalidStateError") {
      return undefined;
    } else {
      throw error;
    }
  }
};

/** `source` fitted in a thumbnail, or `undefined` when it has no size. */
const shrunk = (
  source: ImageBitmap | HTMLVideoElement,
  width: number,
  height: number,
): string | undefined => {
  const longest = Math.max(width, height);
  if (longest === 0) {
    return undefined;
  } else {
    const scale = Math.min(1, LONGEST_SIDE / longest);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d");
    if (context === null) {
      throw new Error("the page has no canvas to draw a thumbnail on");
    } else {
      context.imageSmoothingQuality = "high";
      context.drawImage(source, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/png").split(",")[1];
    }
  }
};
