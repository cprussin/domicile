// Reads and writes PNGs, for `nativeImage`: what a resize, a crop or a bitmap
// needs, with no image library.

import { crc32, deflateSync, inflateSync } from "node:zlib";

/** A picture, row by row from the top, 4 bytes a pixel: R, G, B, A. */
export type Bitmap = {
  readonly width: number;
  readonly height: number;
  readonly rgba: Uint8Array;
};

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

const isPng = (bytes: Uint8Array) =>
  bytes.length >= 24 && SIGNATURE.every((byte, at) => bytes[at] === byte);

/** A PNG's size, from its header, or undefined for something else. */
export const pngSize = (bytes: Uint8Array) => {
  if (!isPng(bytes)) {
    return undefined;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { height: view.getUint32(20), width: view.getUint32(16) };
};

/** Each chunk's type and data, in order. */
const chunks = function* (bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = SIGNATURE.length;
  while (at + 8 <= bytes.length) {
    const length = view.getUint32(at);
    const type = new TextDecoder().decode(bytes.subarray(at + 4, at + 8));
    yield { data: bytes.subarray(at + 8, at + 8 + length), type };
    at += 12 + length;
  }
};

/** Channels a pixel has and the bits a sample may take, by color type. */
const COLOR_TYPES: Readonly<
  Record<number, { readonly channels: number; readonly depths: number[] }>
> = {
  0: { channels: 1, depths: [1, 2, 4, 8, 16] },
  2: { channels: 3, depths: [8, 16] },
  3: { channels: 1, depths: [1, 2, 4, 8] },
  4: { channels: 2, depths: [8, 16] },
  6: { channels: 4, depths: [8, 16] },
};

/** Where a pass's first pixel is, and how far apart its pixels are. */
type Pass = {
  readonly x: number;
  readonly y: number;
  readonly dx: number;
  readonly dy: number;
};

/** The passes of each interlace method: the whole picture, or Adam7's seven. */
const PASSES: Readonly<Record<number, readonly Pass[]>> = {
  0: [{ dx: 1, dy: 1, x: 0, y: 0 }],
  1: [
    { dx: 8, dy: 8, x: 0, y: 0 },
    { dx: 8, dy: 8, x: 4, y: 0 },
    { dx: 4, dy: 8, x: 0, y: 4 },
    { dx: 4, dy: 4, x: 2, y: 0 },
    { dx: 2, dy: 4, x: 0, y: 2 },
    { dx: 2, dy: 2, x: 1, y: 0 },
    { dx: 1, dy: 2, x: 0, y: 1 },
  ],
};

const paeth = (left: number, up: number, upLeft: number) => {
  const guess = left + up - upLeft;
  const toLeft = Math.abs(guess - left);
  const toUp = Math.abs(guess - up);
  const toUpLeft = Math.abs(guess - upLeft);
  if (toLeft <= toUp && toLeft <= toUpLeft) {
    return left;
  } else if (toUp <= toUpLeft) {
    return up;
  } else {
    return upLeft;
  }
};

/** Undoes each row's filter in place, answering the rows without them. */
const unfilter = (
  data: Uint8Array,
  height: number,
  stride: number,
  step: number,
) => {
  const out = new Uint8Array(height * stride);
  for (let row = 0; row < height; row += 1) {
    const filter = data[row * (stride + 1)];
    const line = data.subarray(
      row * (stride + 1) + 1,
      (row + 1) * (stride + 1),
    );
    const at = row * stride;
    for (let x = 0; x < stride; x += 1) {
      const left = x >= step ? (out[at + x - step] ?? 0) : 0;
      const up = row > 0 ? (out[at - stride + x] ?? 0) : 0;
      const upLeft =
        row > 0 && x >= step ? (out[at - stride + x - step] ?? 0) : 0;
      const raw = line[x] ?? 0;
      const predicted = [
        0,
        left,
        up,
        Math.floor((left + up) / 2),
        paeth(left, up, upLeft),
      ][filter ?? 0];
      if (predicted === undefined) {
        throw new Error(
          `this PNG has a row filter ${filter}, which PNG has not`,
        );
      }
      out[at + x] = (raw + predicted) & 0xff;
    }
  }
  return out;
};

/** Reads a PNG into RGBA. */
export const decodePng = (bytes: Uint8Array): Bitmap => {
  if (!isPng(bytes)) {
    throw new Error("not a PNG: its first bytes are not PNG's signature");
  }
  let header: Uint8Array | undefined;
  let palette: Uint8Array = new Uint8Array();
  let transparency: Uint8Array = new Uint8Array();
  const data: Uint8Array[] = [];
  for (const chunk of chunks(bytes)) {
    if (chunk.type === "IHDR") {
      header = chunk.data;
    } else if (chunk.type === "PLTE") {
      palette = chunk.data;
    } else if (chunk.type === "tRNS") {
      transparency = chunk.data;
    } else if (chunk.type === "IDAT") {
      data.push(chunk.data);
    }
  }
  if (header === undefined) {
    throw new Error("not a PNG: it has no IHDR");
  }
  const view = new DataView(header.buffer, header.byteOffset, 13);
  const width = view.getUint32(0);
  const height = view.getUint32(4);
  const depth = header[8] ?? 0;
  const colorType = header[9] ?? 0;
  const { channels, depths } = COLOR_TYPES[colorType] ?? {
    channels: 0,
    depths: [],
  };
  const passes = PASSES[header[12] ?? 0];
  if (!depths.includes(depth)) {
    throw new Error(
      `this PNG has color type ${colorType} at ${depth} bits, which PNG has not`,
    );
  } else if (passes === undefined) {
    throw new Error(
      `this PNG has interlace method ${header[12]}, which PNG has not`,
    );
  }
  const color = colorOf(colorType, depth, palette, transparency);
  // Its rows hold R, G, B and maybe A as they are. A screenshot is one, and has
  // too many pixels to make an array for each.
  const isRgba = depth === 8 && channels >= 3 && transparency.length === 0;
  const inflated = inflateSync(Buffer.concat(data));
  const pixelBits = channels * depth;
  const rgba = new Uint8Array(width * height * 4);
  let read = 0;
  for (const { dx, dy, x, y } of passes) {
    const columns = Math.ceil((width - x) / dx);
    const lines = Math.ceil((height - y) / dy);
    // A small picture leaves some passes with no pixel, and no rows.
    if (columns > 0 && lines > 0) {
      const stride = Math.ceil((columns * pixelBits) / 8);
      const rows = unfilter(
        inflated.subarray(read),
        lines,
        stride,
        Math.max(1, pixelBits / 8),
      );
      read += lines * (stride + 1);
      for (let line = 0; line < lines; line += 1) {
        const row = rows.subarray(line * stride, (line + 1) * stride);
        for (let column = 0; column < columns; column += 1) {
          const pixel = (y + line * dy) * width + x + column * dx;
          if (isRgba) {
            const from = column * channels;
            rgba[pixel * 4] = row[from] ?? 0;
            rgba[pixel * 4 + 1] = row[from + 1] ?? 0;
            rgba[pixel * 4 + 2] = row[from + 2] ?? 0;
            rgba[pixel * 4 + 3] = channels === 4 ? (row[from + 3] ?? 0) : 255;
          } else {
            const samples = Array.from({ length: channels }, (_, channel) =>
              sampleAt(row, column * channels + channel, depth),
            );
            rgba.set(color(samples), pixel * 4);
          }
        }
      }
    }
  }
  return { height, rgba, width };
};

/** A row's sample `index`, of `depth` bits, the first in a byte's high bits. */
const sampleAt = (row: Uint8Array, index: number, depth: number) => {
  if (depth === 16) {
    return ((row[index * 2] ?? 0) << 8) | (row[index * 2 + 1] ?? 0);
  } else {
    const bit = index * depth;
    return (
      ((row[bit >> 3] ?? 0) >> (8 - depth - (bit % 8))) & ((1 << depth) - 1)
    );
  }
};

/** How a pixel's samples make its R, G, B and A. */
const colorOf = (
  colorType: number,
  depth: number,
  palette: Uint8Array,
  transparency: Uint8Array,
) => {
  const most = 2 ** depth - 1;
  const byte = (sample = 0) => Math.round((sample * 255) / most);
  // The one color tRNS makes clear, outside a palette: a sample is 2 bytes.
  const clear = Array.from({ length: transparency.length / 2 }, (_, index) =>
    sampleAt(transparency, index, 16),
  );
  const isClear = (samples: readonly number[]) =>
    clear.length > 0 && samples.every((sample, at) => sample === clear[at]);
  return (samples: readonly number[]) => {
    const [first = 0, second, third, fourth] = samples;
    switch (colorType) {
      case 3: {
        const [red = 0, green = 0, blue = 0] = palette.subarray(first * 3);
        return [red, green, blue, transparency[first] ?? 255];
      }
      case 0: {
        const gray = byte(first);
        return [gray, gray, gray, isClear(samples) ? 0 : 255];
      }
      case 4: {
        const gray = byte(first);
        return [gray, gray, gray, byte(second)];
      }
      case 2: {
        const alpha = isClear(samples) ? 0 : 255;
        return [byte(first), byte(second), byte(third), alpha];
      }
      default: {
        return [byte(first), byte(second), byte(third), byte(fourth)];
      }
    }
  };
};

const chunk = (type: string, data: Uint8Array) => {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set(new TextEncoder().encode(type), 4);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
};

/** Writes RGBA as a PNG. */
export const encodePng = ({ height, rgba, width }: Bitmap): Uint8Array => {
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header.set([8, 6, 0, 0, 0], 8);
  const rows = new Uint8Array(height * (width * 4 + 1));
  for (let row = 0; row < height; row += 1) {
    rows.set(
      rgba.subarray(row * width * 4, (row + 1) * width * 4),
      row * (width * 4 + 1) + 1,
    );
  }
  return new Uint8Array(
    Buffer.concat([
      new Uint8Array(SIGNATURE),
      chunk("IHDR", header),
      chunk("IDAT", deflateSync(rows)),
      chunk("IEND", new Uint8Array()),
    ]),
  );
};
