// What is inside a file, for its preview.

import type { Files } from "@domicile-desktop/sdk/desktop/files";
import type { AudioTags } from "@domicile-desktop/sdk/file-preview";
import {
  FilePreviewKind,
  previewFile,
} from "@domicile-desktop/sdk/file-preview";
import {
  FileKind,
  fileKindOf,
} from "@domicile-desktop/sdk-component-library/file-kind";

import type { Entry } from "./entry";
import { EntryKind } from "./entry";
import { readWhole } from "./read-whole";

const MEGABYTE = 1024 * 1024;

/** The largest picture or PDF read, in bytes. */
const MOST_PICTURE = 128 * MEGABYTE;

/** The largest video or sound read, in bytes. */
const MOST_MEDIA = 512 * MEGABYTE;

/** Bytes of a text shown. */
const MOST_TEXT = 64 * 1024;

export enum InsideKind {
  Picture,
  Video,
  Sound,
  Pdf,
  Text,
  /** Nothing the app can show, as in a folder or an archive. */
  Nothing,
  TooBig,
}

export const Inside = {
  Nothing: () => ({ kind: InsideKind.Nothing as const }),
  Pdf: (file: Blob) => ({ file, kind: InsideKind.Pdf as const }),
  Picture: (file: Blob) => ({ file, kind: InsideKind.Picture as const }),
  Sound: (file: Blob, tags: AudioTags) => ({
    file,
    kind: InsideKind.Sound as const,
    tags,
  }),
  /** `cut` when the file holds more. */
  Text: (text: string, cut: boolean) => ({
    cut,
    kind: InsideKind.Text as const,
    text,
  }),
  TooBig: () => ({ kind: InsideKind.TooBig as const }),
  Video: (file: Blob) => ({ file, kind: InsideKind.Video as const }),
};

export type Inside = ReturnType<(typeof Inside)[keyof typeof Inside]>;

/** The file calls a preview makes. */
export type PreviewFiles = Pick<Files, "read" | "readDir" | "stat">;

/** What is inside `entry`, or `undefined` once `signal` aborts. */
export const readInside = (
  files: PreviewFiles,
  entry: Entry,
  signal: AbortSignal,
): Promise<Inside | undefined> =>
  entry.kind === EntryKind.File
    ? readFile(files, entry, signal)
    : Promise.resolve(Inside.Nothing());

const readFile = (
  files: PreviewFiles,
  entry: Entry,
  signal: AbortSignal,
): Promise<Inside | undefined> => {
  const whole = async (
    most: number,
    made: (file: Blob) => Inside,
    type?: string,
  ): Promise<Inside | undefined> => {
    if (entry.size > most) {
      return Inside.TooBig();
    } else {
      const file = await readWhole(files, entry.path, {
        signal,
        ...(type === undefined ? {} : { type }),
      });
      return file === undefined ? undefined : made(file);
    }
  };
  switch (fileKindOf(entry.name)) {
    case FileKind.Image: {
      return whole(
        MOST_PICTURE,
        Inside.Picture,
        // The one kind of picture a browser can't tell by its contents.
        entry.name.toLowerCase().endsWith(".svg") ? "image/svg+xml" : undefined,
      );
    }
    case FileKind.Video: {
      return whole(MOST_MEDIA, Inside.Video);
    }
    case FileKind.Pdf: {
      return whole(MOST_PICTURE, Inside.Pdf, "application/pdf");
    }
    case FileKind.Archive: {
      return Promise.resolve(Inside.Nothing());
    }
    case FileKind.Audio:
    case FileKind.Code:
    case FileKind.Document:
    case FileKind.Other: {
      return readByContents(files, entry, (tags) =>
        whole(MOST_MEDIA, (file) => Inside.Sound(file, tags)),
      );
    }
  }
};

/** A text, or a sound as `sound` reads it. */
const readByContents = async (
  files: PreviewFiles,
  { path, size }: Entry,
  sound: (tags: AudioTags) => Promise<Inside | undefined>,
): Promise<Inside | undefined> => {
  const preview = await previewFile({ files }, path, { textBytes: MOST_TEXT });
  switch (preview.kind) {
    case FilePreviewKind.Text: {
      return Inside.Text(preview.text, size > MOST_TEXT);
    }
    case FilePreviewKind.Audio: {
      return sound(preview.tags);
    }
    case FilePreviewKind.Binary:
    case FilePreviewKind.Directory: {
      return Inside.Nothing();
    }
    case FilePreviewKind.Unreadable: {
      throw new Error(`cannot read ${path}`);
    }
  }
};
