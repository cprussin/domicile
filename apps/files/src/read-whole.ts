import type { Files } from "@domicile-desktop/sdk/desktop/files";

/** Bytes read at a time, so one that is no longer wanted soon stops. */
const SLICE = 4 * 1024 * 1024;

/**
 * The whole file at `path`, or `undefined` once `signal` aborts. A file that
 * shrinks as it is read ends early.
 */
export const readWhole = async (
  files: Pick<Files, "read">,
  path: string,
  { most = Number.POSITIVE_INFINITY, signal, type }: Options = {},
): Promise<Blob | undefined> => {
  const slices: BlobPart[] = [];
  let offset = 0;
  let more = true;
  while (more && signal?.aborted !== true) {
    const length = Math.min(SLICE, most - offset);
    const slice = (await files.read(path, { length, offset })).match({
      Err: ({ message }) => {
        throw new Error(`cannot read ${path}: ${message}`);
      },
      Ok: (bytes) => new Uint8Array(bytes),
    });
    slices.push(slice);
    offset += slice.length;
    more = slice.length === length && offset < most;
  }
  return signal?.aborted === true
    ? undefined
    : new Blob(slices, type === undefined ? {} : { type });
};

type Options = {
  /** The most bytes to read. */
  most?: number;
  signal?: AbortSignal;
  /** The file's MIME type. */
  type?: string;
};
