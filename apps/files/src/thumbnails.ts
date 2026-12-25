// The small pictures files show as. The files service keeps them for the next
// time, and finds those other apps made.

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
import type { FilesService } from "./files-service";
import type { PreviewFiles } from "./inside";
import { readWhole } from "./read-whole";

const MEGABYTE = 1024 * 1024;

/** The largest picture read to draw it small, in bytes. */
const MOST_PICTURE = 64 * MEGABYTE;

/** The largest SVG shown small, in bytes. */
const MOST_DRAWING = MEGABYTE;

/** What of a video is read: enough for a frame when its index is first. */
const VIDEO_START = 16 * MEGABYTE;

/** Bytes of a text drawn as a page. */
const PAGE_TEXT = 1500;

/** The most thumbnails made at once. */
const AT_ONCE = 4;

/** The most thumbnails held. */
const MOST_HELD = 1000;

export enum ThumbnailKind {
  Picture,
  Page,
  Video,
}

export const Thumbnail = {
  /** The start of a text. */
  Page: (text: string) => ({ kind: ThumbnailKind.Page as const, text }),
  Picture: (url: string) => ({ kind: ThumbnailKind.Picture as const, url }),
  /**
   * The start of a video that `changed` then, to take a frame of for
   * `Thumbnails.keep`.
   */
  Video: (file: Blob, changed: number) => ({
    changed,
    file,
    kind: ThumbnailKind.Video as const,
  }),
};

export type Thumbnail = ReturnType<(typeof Thumbnail)[keyof typeof Thumbnail]>;

export type Thumbnails = {
  /**
   * Makes `picture`, a small PNG in base64, what `entry` shows as. It was drawn
   * of the file as it was when it had `changed`.
   */
  keep: (entry: Entry, picture: string, changed: number) => Promise<Thumbnail>;
  /** What `entry` shows as, or `undefined` for its icon. */
  of: (entry: Entry) => Promise<Thumbnail | undefined>;
};

type Sources = {
  /**
   * `file` drawn small, as a PNG in base64, or `undefined` when it is broken
   * or of a kind that can't be drawn.
   */
  draw: (file: Blob) => Promise<string | undefined>;
  files: PreviewFiles;
  service: Pick<FilesService, "keepThumbnail" | "thumbnail">;
};

export const thumbnailsFrom = (sources: Sources): Thumbnails => {
  const held = new Map<string, Promise<Thumbnail | undefined>>();
  const queued = queueOf(AT_ONCE);
  const keyOf = ({ changed, path }: Entry) => `${changed}:${path}`;
  return {
    keep: async (entry, picture, changed) => {
      const made = pictured(picture);
      held.set(keyOf(entry), Promise.resolve(made));
      await sources.service.keepThumbnail(entry.path, picture, changed);
      return made;
    },
    of: (entry) => {
      const key = keyOf(entry);
      const known = held.get(key);
      if (known === undefined) {
        const made = queued(() => thumbnailOf(sources, entry));
        held.set(key, made);
        for (const oldest of held.keys()) {
          if (held.size > MOST_HELD) {
            held.delete(oldest);
          } else {
            break;
          }
        }
        return made;
      } else {
        return known;
      }
    },
  };
};

const thumbnailOf = (
  { draw, files, service }: Sources,
  entry: Entry,
): Promise<Thumbnail | undefined> => {
  const kept = async (
    made: (changed: number) => Promise<Thumbnail | undefined>,
  ): Promise<Thumbnail | undefined> => {
    const { changed, picture } = await service.thumbnail(entry.path);
    return picture === undefined ? made(changed) : pictured(picture);
  };
  const drawn = async (changed: number) => {
    const file = await readWhole(files, entry.path);
    const picture = file === undefined ? undefined : await draw(file);
    if (picture === undefined) {
      return undefined;
    } else {
      await service.keepThumbnail(entry.path, picture, changed);
      return pictured(picture);
    }
  };
  const filmed = async (changed: number) => {
    const file = await readWhole(files, entry.path, { most: VIDEO_START });
    return file === undefined ? undefined : Thumbnail.Video(file, changed);
  };
  if (entry.kind === EntryKind.File) {
    switch (fileKindOf(entry.name)) {
      case FileKind.Image: {
        return entry.name.toLowerCase().endsWith(".svg")
          ? drawing(files, entry)
          : kept((changed) =>
              entry.size > MOST_PICTURE
                ? Promise.resolve(undefined)
                : drawn(changed),
            );
      }
      case FileKind.Video: {
        return kept(filmed);
      }
      case FileKind.Audio:
      case FileKind.Code:
      case FileKind.Document: {
        return readByContents(files, entry);
      }
      case FileKind.Pdf:
      case FileKind.Archive:
      case FileKind.Other: {
        return Promise.resolve(undefined);
      }
    }
  } else {
    return Promise.resolve(undefined);
  }
};

/** An SVG, which draws at any size: as it is, unless it is large. */
const drawing = async (
  files: PreviewFiles,
  { path, size }: Entry,
): Promise<Thumbnail | undefined> => {
  const file = size > MOST_DRAWING ? undefined : await readWhole(files, path);
  return file === undefined
    ? undefined
    : Thumbnail.Picture(
        `data:image/svg+xml,${encodeURIComponent(await file.text())}`,
      );
};

const pictured = (picture: string): Thumbnail =>
  Thumbnail.Picture(`data:image/png;base64,${picture}`);

/** A song's cover, or the start of a text. */
const readByContents = async (
  files: PreviewFiles,
  { path }: Entry,
): Promise<Thumbnail | undefined> => {
  const preview = await previewFile({ files }, path, { textBytes: PAGE_TEXT });
  switch (preview.kind) {
    case FilePreviewKind.Audio: {
      const { cover } = preview.tags;
      return cover === undefined ? undefined : Thumbnail.Picture(cover);
    }
    case FilePreviewKind.Text: {
      return preview.text.trim() === ""
        ? undefined
        : Thumbnail.Page(preview.text);
    }
    case FilePreviewKind.Binary:
    case FilePreviewKind.Directory: {
      return undefined;
    }
    case FilePreviewKind.Unreadable: {
      throw new Error(`cannot read ${path}`);
    }
  }
};

/** Runs what it is given in turn, at most `atOnce` at a time. */
const queueOf = (atOnce: number) => {
  const waiting: (() => void)[] = [];
  let running = 0;
  return async <T>(run: () => Promise<T>): Promise<T> => {
    if (running === atOnce) {
      // The one that ends hands its turn on.
      await new Promise<void>((resolve) => {
        waiting.push(resolve);
      });
    } else {
      running += 1;
    }
    try {
      return await run();
    } finally {
      const next = waiting.shift();
      if (next === undefined) {
        running -= 1;
      } else {
        next();
      }
    }
  };
};
