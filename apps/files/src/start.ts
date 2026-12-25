// Where a window opens, from the `#<path>` that `domicile open` gives it.

import type { Files } from "@domicile-desktop/sdk/desktop/files";
import { FileType } from "@domicile-desktop/sdk/system";

import { parentOf } from "./place";

export type Start = {
  folder: string;
  /** The path of what is picked in it. */
  pick: string | undefined;
};

/** What ends a hash that picks what it names, even a folder. */
const PICKED = "?pick";

/**
 * The folder `hash` names, or that of the file it names, with the file
 * picked. `undefined` when it names none. A path with nothing at it opens as
 * a folder, which then says so.
 */
export const startAt = async (
  files: Pick<Files, "stat">,
  hash: string,
): Promise<Start | undefined> => {
  const path = decoded(hash.replace(/^#/u, "").replace(/\?pick$/u, ""));
  if (path.startsWith("/")) {
    const parent = parentOf(path);
    const isFile = (await files.stat(path)).match({
      Err: () => false,
      Ok: ({ fileType }) => fileType !== FileType.Directory,
    });
    return (isFile || hash.endsWith(PICKED)) && parent !== undefined
      ? { folder: parent, pick: path }
      : { folder: path, pick: undefined };
  } else {
    return undefined;
  }
};

/** `path` decoded, or as it is when it was typed with no encoding. */
const decoded = (path: string): string => {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
};
