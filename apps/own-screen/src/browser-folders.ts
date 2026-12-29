// The user's folders, which the page has no way to but the browser process.

import type { Result } from "@cprussin/option-result";
import { Err, Ok } from "@cprussin/option-result";
import type { Stat, SystemError } from "@domicile-desktop/sdk/system";
import { FileType, SystemErrorKind } from "@domicile-desktop/sdk/system";
import type { Folders } from "@domicile-desktop/sdk-component-library/folders";
import { userFoldersIn } from "@domicile-desktop/sdk-component-library/user-folders";
import { z } from "zod";

import type { FoldersAsk, HearFolders, Send } from "./browser";
import { askFolders } from "./browser";

/** The folders a `FilePicker` browses, and what hears the browser's replies. */
export const browserFolders = (
  send: Send,
): { folders: Folders; hear: HearFolders } => {
  const waiting = new Map<number, (reply: Reply) => void>();
  let asked = 0;
  const ask = (wanted: FoldersAsk): Promise<Reply> =>
    new Promise((resolve) => {
      asked += 1;
      waiting.set(asked, resolve);
      askFolders(send, asked, wanted);
    });
  return {
    folders: {
      create: async (path) => madeOf(await ask({ kind: "create", path })),
      list: async (path) => namesIn(await ask({ kind: "list", path })),
      userFolders: (home) =>
        userFoldersIn(
          {
            // It reads only the file that names the folders.
            readText: async () =>
              textOf(await ask({ kind: "userDirs", path: home })),
            stat: async (path) => folderOf(await ask({ kind: "find", path })),
          },
          home,
        ),
      // The dialog is up for a moment, so what changes meanwhile waits for the
      // folder to be entered again.
      watch: () => () => undefined,
    },
    hear: (id, reply) => {
      const heard = replySchema.parse(reply);
      waiting.get(id)?.(heard);
      waiting.delete(id);
    },
  };
};

type Reply = z.infer<typeof replySchema>;

const ERRORS = {
  already_exists: SystemErrorKind.AlreadyExists,
  not_found: SystemErrorKind.NotFound,
  other: SystemErrorKind.Other,
  permission_denied: SystemErrorKind.PermissionDenied,
} as const;

/** What `AnswerFolders` in the engine says. */
const replySchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("created") }),
  z.object({
    error: z
      .enum(["already_exists", "not_found", "other", "permission_denied"])
      .transform((name) => ERRORS[name]),
    kind: z.literal("failed"),
    message: z.string(),
  }),
  z.object({ kind: z.literal("found"), path: z.string() }),
  z.object({ kind: z.literal("listed"), names: z.array(z.string()) }),
  z.object({ kind: z.literal("read"), text: z.string() }),
]);

const madeOf = (reply: Reply): Result<"created", SystemError> =>
  reply.kind === "created" ? Ok("created") : Err(errorOf(reply));

const textOf = (reply: Reply): Result<string, SystemError> =>
  reply.kind === "read" ? Ok(reply.text) : Err(errorOf(reply));

const folderOf = (reply: Reply): Result<Stat, SystemError> =>
  reply.kind === "found"
    ? Ok({
        fileType: FileType.Directory,
        modifiedMs: undefined,
        realPath: reply.path,
        size: 0,
      })
    : Err(errorOf(reply));

const namesIn = (reply: Reply): readonly string[] => {
  if (reply.kind === "listed") {
    return reply.names;
  } else {
    throw new DOMException(errorOf(reply).message, "NotReadableError");
  }
};

const errorOf = (reply: Reply): SystemError => {
  if (reply.kind === "failed") {
    return { kind: reply.error, message: reply.message };
  } else {
    throw new TypeError(
      `the browser answered a question about folders with "${reply.kind}", which it was not asked`,
    );
  }
};
