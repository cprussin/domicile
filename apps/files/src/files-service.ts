// `domicile-files`, the process the app runs, as the app uses it. Every reply
// is parsed. The protocol is `domicile_files::wire`'s, which the schemas are
// generated from.

import type { Spawn } from "@domicile-desktop/app-host-client/framed-client";
import {
  framedClient,
  RefusedError,
} from "@domicile-desktop/app-host-client/framed-client";
import type { z } from "zod";

import type {
  failureSchema,
  hitSchema,
  itemSchema,
  moveSchema,
  openerSchema,
  trashedItemSchema,
  troubleSchema,
} from "./files-wire-schemas";
import { filesEventSchema, filesReplySchema } from "./files-wire-schemas";
import type { Clash, FilesRequest, Query } from "./files-wire-types";

export type Item = z.output<typeof itemSchema>;
export type TrashedItem = z.output<typeof trashedItemSchema>;
export type Hit = z.output<typeof hitSchema>;
export type Trouble = z.output<typeof troubleSchema>;

/** Where an item was and where it is. */
export type Move = z.output<typeof moveSchema>;
/** What was not done to an item, and why. */
export type Failure = z.output<typeof failureSchema>;

/**
 * What was done to some items: each is in one of the two, or in both when a
 * move could not delete the original.
 */
export type Moved = { failed: readonly Failure[]; moved: readonly Move[] };

/** A move's or copy's end. */
export type Transferred = Moved & {
  /** What was in the way, now in the trash. */
  replaced: readonly Move[];
};

/** A move or copy to make. */
export type Transfer = {
  clash: Clash;
  into: string;
  paths: readonly string[];
  type: "copy" | "move";
};

/** A move, copy or zip under way. */
export type Transferring = {
  cancel: () => void;
  done: Promise<Transferred>;
};

/** What a folder holds, in no order. */
export type Listing = {
  items: readonly Item[];
  /** How many more items have names no message can carry. */
  unnamed: number;
};

/** What the trash holds on every drive, in no order. */
export type Trash = {
  /** The folders the items are in, to watch. */
  folders: readonly string[];
  items: readonly TrashedItem[];
  unnamed: number;
};

/** A file on no drive yet, such as a picture from a web page. */
export type Contents = Pick<File, "name" | "size" | "slice">;

/** Bytes on a drive. */
export type Space = { free: number; total: number };

/** A search under way. */
export type Searching = {
  cancel: () => void;
  /** Whether it found all there is. */
  done: Promise<boolean>;
};

/** An app that opens a file. */
export type Opener = z.output<typeof openerSchema>;

export type Openers = {
  /**
   * The one to open it with first, or every app that opens files when none is
   * for its type.
   */
  apps: readonly Opener[];
  /** Whether any is for its type. */
  known: boolean;
};

export type KeptThumbnail = {
  /** When the file changed, in seconds since 1970. */
  changed: number;
  /** A PNG in base64, unless none is kept or the file changed since. */
  picture: string | undefined;
};

/** Hears how many bytes of how many are done. */
export type OnProgress = (done: number, total: number) => void;

/** What the app asks of the service. Paths are absolute. */
export type FilesService = {
  /** Makes a zip called `name` of the items, beside the first. */
  compress: (
    paths: readonly string[],
    name: string,
    onProgress: OnProgress,
  ) => Transferring;
  /** Deletes each item forever, and gives those it could not. */
  delete: (paths: readonly string[]) => Promise<readonly Failure[]>;
  /**
   * Unpacks the zip at `path` beside it: one item as it is, more in a folder
   * with the zip's name.
   */
  extract: (path: string, onProgress: OnProgress) => Transferring;
  /**
   * Keeps a small PNG, in base64, as the thumbnail of a file. `changed` is
   * what `thumbnail` gave before it was drawn.
   */
  keepThumbnail: (
    path: string,
    picture: string,
    changed: number,
  ) => Promise<void>;
  list: (folder: string) => Promise<Listing>;
  listTrash: () => Promise<Trash>;
  openers: (path: string) => Promise<Openers>;
  /** Moves each trashed item back to where it was. */
  putBack: (paths: readonly string[]) => Promise<Moved>;
  /** Gives an item a new name in its folder, and gives its new path. */
  rename: (path: string, name: string) => Promise<string>;
  /**
   * Makes a file of `contents` in the folder `into`, named as it is or by
   * another name when that is taken, and gives its path.
   */
  save: (into: string, contents: Contents) => Promise<string>;
  /** Looks in `folder` and every folder in it, giving finds as they come. */
  search: (
    folder: string,
    query: Query,
    onFound: (hits: readonly Hit[]) => void,
  ) => Searching;
  /** The room on the drive that `path` is on. */
  space: (path: string) => Promise<Space>;
  thumbnail: (path: string) => Promise<KeptThumbnail>;
  /** Moves or copies, telling how many bytes of how many it has copied. */
  transfer: (transfer: Transfer, onProgress: OnProgress) => Transferring;
  /** Puts each item in the trash. `at` is the local time. */
  trash: (paths: readonly string[], at: string) => Promise<Moved>;
};

/**
 * The service as a process the app spawns. It starts on the first request, and
 * again after it ends.
 */
export const spawnedFilesService = (spawn: Spawn): FilesService => {
  const searches = new Map<number, (hits: readonly Hit[]) => void>();
  const transfers = new Map<number, OnProgress>();
  const { ask, send } = framedClient<
    FilesRequest,
    z.output<typeof filesReplySchema>,
    z.output<typeof filesEventSchema>
  >({
    name: "The files service",
    onEvent: (event) => {
      if (event.type === "found") {
        searches.get(event.search)?.(event.hits);
      } else {
        transfers.get(event.transfer)?.(event.done, event.total);
      }
    },
    parseEvent: (message) => filesEventSchema.parse(message),
    parseReply: (message) => filesReplySchema.parse(message),
    spawn,
  });
  const cancel = (request: number) => () => {
    ask({ request, type: "cancel" }, "canceled").catch((error: unknown) => {
      // biome-ignore lint/suspicious/noConsole: what was to stop tells the user how it ended
      console.error("cannot cancel a request", error);
    });
  };
  const transferring = (
    request: FilesRequest,
    onProgress: OnProgress,
  ): Transferring => {
    const { id, reply } = send(request);
    transfers.set(id, onProgress);
    return {
      cancel: cancel(id),
      done: reply
        .then((answer) => {
          if (answer.type === "transferred") {
            return answer;
          } else {
            throw new Error(`The files service answered ${answer.type}`);
          }
        })
        .finally(() => {
          transfers.delete(id);
        }),
    };
  };
  return {
    compress: (paths, name, onProgress) =>
      transferring({ name, paths, type: "compress" }, onProgress),
    delete: async (paths) =>
      (await ask({ paths, type: "delete" }, "deleted")).failed,
    extract: (path, onProgress) =>
      transferring({ path, type: "extract" }, onProgress),
    keepThumbnail: async (path, picture, changed) => {
      await ask(
        { changed, path, picture, type: "keep_thumbnail" },
        "thumbnail_kept",
      );
    },
    list: (folder) => ask({ folder, type: "list" }, "listing"),
    listTrash: () => ask({ type: "list_trash" }, "trash"),
    openers: (path) => ask({ path, type: "openers" }, "openers"),
    putBack: (paths) => ask({ paths, type: "put_back" }, "moved"),
    rename: async (path, name) =>
      (await ask({ name, path, type: "rename" }, "renamed")).path,
    save: async (into, contents) => {
      const more = contents.size > PART;
      const { path } = await ask(
        {
          contents: await base64Of(contents.slice(0, PART)),
          into,
          more,
          name: contents.name,
          type: "save",
        },
        "saved",
      );
      try {
        for (let at = PART; at < contents.size; at += PART) {
          await ask(
            {
              contents: await base64Of(contents.slice(at, at + PART)),
              path,
              type: "append",
            },
            "appended",
          );
        }
        return more
          ? (await ask({ name: contents.name, path, type: "keep" }, "saved"))
              .path
          : path;
      } catch (error) {
        // Half a file is no use.
        await ask({ paths: [path], type: "delete" }, "deleted");
        throw error;
      }
    },
    search: (folder, query, onFound) => {
      const { id, reply } = send({ folder, query, type: "search" });
      searches.set(id, onFound);
      return {
        cancel: cancel(id),
        done: reply
          .then((answer) => {
            if (answer.type === "searched") {
              return answer.all;
            } else {
              throw new Error(`The files service answered ${answer.type}`);
            }
          })
          .finally(() => {
            searches.delete(id);
          }),
      };
    },
    space: async (path) => {
      const { free, total } = await ask({ path, type: "space" }, "space");
      return { free, total };
    },
    thumbnail: async (path) => {
      const { changed, picture } = await ask(
        { path, type: "thumbnail" },
        "thumbnail",
      );
      return { changed, picture };
    },
    transfer: transferring,
    trash: (paths, at) => ask({ at, paths, type: "trash" }, "moved"),
  };
};

/** How much of a file one message holds, in bytes, as it is all in memory. */
const PART = 8 * 1024 * 1024;

const base64Of = async (part: Blob): Promise<string> =>
  new Uint8Array(await part.arrayBuffer()).toBase64();

/** Why the service refused, or `undefined` for any other error. */
export const troubleOf = (error: unknown): Trouble | undefined => {
  if (error instanceof RefusedError) {
    const reply = filesReplySchema.parse(error.reply);
    return reply.type === "refused" ? reply.trouble : undefined;
  } else {
    return undefined;
  }
};
