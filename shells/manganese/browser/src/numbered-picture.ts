/** Where an element is in the view, and the number it is drawn with. */
export type NumberedBox = { box: DOMRectReadOnly; number: number };

/** Draws a page's picture with its picked elements numbered, as a PNG. */
export type NumberPicture = (
  picture: string,
  boxes: readonly NumberedBox[],
  width: number,
) => Promise<Blob>;

/** What {@link drawNumbers} draws with, of a canvas's 2D context. */
export type Canvas2D = Pick<
  OffscreenCanvasRenderingContext2D,
  | "arc"
  | "beginPath"
  | "fillStyle"
  | "fillText"
  | "font"
  | "lineWidth"
  | "strokeRect"
  | "strokeStyle"
  | "textAlign"
  | "textBaseline"
> & { fill: () => void };

/**
 * `picture`, a base64 PNG `data:` URL of a page, with each of `boxes`
 * outlined and numbered. `boxes` are in the CSS pixels of the view,
 * which is `width` of them wide. The picture is decoded from its bytes, never
 * loaded by address.
 */
export const numberedPicture: NumberPicture = async (picture, boxes, width) => {
  const image = await createImageBitmap(
    new Blob([Uint8Array.fromBase64(picture.slice(picture.indexOf(",") + 1))], {
      type: "image/png",
    }),
  );
  const canvas = new OffscreenCanvas(image.width, image.height);
  const context = canvas.getContext("2d");
  if (context === null) {
    throw new Error("a canvas has no 2D context to number a page's picture on");
  } else {
    context.drawImage(image, 0, 0);
    drawNumbers(context, boxes, image.width / width);
    return await canvas.convertToBlob({ type: "image/png" });
  }
};

/**
 * Outlines each of `boxes` and puts its number at its top left corner,
 * `scale` picture pixels to a box's. Sets only plain strings and numbers on
 * the canvas, so the security gate sees no object set on it.
 */
export const drawNumbers = (
  canvas: Canvas2D,
  boxes: readonly NumberedBox[],
  scale: number,
): void => {
  canvas.textAlign = "center";
  canvas.textBaseline = "middle";
  canvas.font = `600 ${(12 * scale).toString()}px sans-serif`;
  for (const { box, number } of boxes) {
    const [x, y, width, height] = [box.x, box.y, box.width, box.height].map(
      (length) => length * scale,
    ) as [number, number, number, number];
    canvas.strokeStyle = PAPER;
    canvas.lineWidth = 6 * scale;
    canvas.strokeRect(x, y, width, height);
    canvas.strokeStyle = INK;
    canvas.lineWidth = 3 * scale;
    canvas.strokeRect(x, y, width, height);
    // A box that starts past the page's edge keeps its number in the picture.
    const [left, top] = [
      Math.max(x, BADGE_RADIUS * scale),
      Math.max(y, BADGE_RADIUS * scale),
    ];
    for (const [color, radius] of [
      [PAPER, BADGE_RADIUS],
      [INK, BADGE_RADIUS - 1.5],
    ] as const) {
      canvas.fillStyle = String(color);
      canvas.beginPath();
      canvas.arc(left, top, radius * scale, 0, 2 * Math.PI);
      canvas.fill();
    }
    canvas.fillStyle = PAPER;
    canvas.fillText(number.toString(), left, top);
  }
};

// Fixed rather than the theme's, so a picture reads the same wherever it is
// pasted: a deep blue over white, which shows on a light or a dark page.
const INK = "#0e6fa8";
const PAPER = "#ffffff";

const BADGE_RADIUS = 12;
