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
  hitSchema,
  itemSchema,
  openerSchema,
  trashedItemSchema,
  troubleSchema,
} from "./files-wire-schemas";
import { filesEventSchema, filesReplySchema } from "./files-wire-schemas";
import type { FilesRequest, Query } from "./files-wire-types";

export type Item = z.output<typeof itemSchema>;
export type TrashedItem = z.output<typeof trashedItemSchema>;
export type Hit = z.output<typeof hitSchema>;
export type Trouble = z.output<typeof troubleSchema>;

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

/** What the app asks of the service. Paths are absolute. */
export type FilesService = {
  /** Keeps a small PNG, in base64, as the thumbnail of a file. */
  keepThumbnail: (path: string, picture: string) => Promise<void>;
  list: (folder: string) => Promise<Listing>;
  listTrash: () => Promise<Trash>;
  openers: (path: string) => Promise<Openers>;
  /** Looks in `folder` and every folder in it, giving finds as they come. */
  search: (
    folder: string,
    query: Query,
    onFound: (hits: readonly Hit[]) => void,
  ) => Searching;
  /** A file's kept thumbnail, a PNG in base64. */
  thumbnail: (path: string) => Promise<string | undefined>;
};

/**
 * The service as a process the app spawns. It starts on the first request, and
 * again after it ends.
 */
export const spawnedFilesService = (spawn: Spawn): FilesService => {
  const searches = new Map<number, (hits: readonly Hit[]) => void>();
  const { ask, send } = framedClient<
    FilesRequest,
    z.output<typeof filesReplySchema>,
    z.output<typeof filesEventSchema>
  >({
    name: "The files service",
    onEvent: (event) => {
      if (event.type === "found") {
        searches.get(event.search)?.(event.hits);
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
  return {
    keepThumbnail: async (path, picture) => {
      await ask({ path, picture, type: "keep_thumbnail" }, "thumbnail_kept");
    },
    list: (folder) => ask({ folder, type: "list" }, "listing"),
    listTrash: () => ask({ type: "list_trash" }, "trash"),
    openers: (path) => ask({ path, type: "openers" }, "openers"),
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
    thumbnail: async (path) =>
      (await ask({ path, type: "thumbnail" }, "thumbnail")).picture,
  };
};

/** Why the service refused, or `undefined` for any other error. */
export const troubleOf = (error: unknown): Trouble | undefined => {
  if (error instanceof RefusedError) {
    const reply = filesReplySchema.parse(error.reply);
    return reply.type === "refused" ? reply.trouble : undefined;
  } else {
    return undefined;
  }
};
