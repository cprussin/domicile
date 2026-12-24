import type { Files as FileCalls } from "@domicile-desktop/sdk/desktop/files";
import { logger } from "@domicile-desktop/sdk/logger";
import { useEffect, useRef, useState } from "react";

const log = logger("components");

type Files = Pick<FileCalls, "read">;

/**
 * A URL an `<img>` can show for the picture at `path`, read through
 * `domicile.files`. `undefined` for no path, until it is read, or when it cannot be
 * read (logged), which calls `onError`. The URL is revoked when the path
 * changes or on unmount.
 */
export const usePictureUrl = (
  files: Files,
  path: string | undefined,
  onError?: () => void,
): string | undefined => {
  const [url, setUrl] = useState<string | undefined>(undefined);
  // The latest, so a new function doesn't read the picture again.
  const failed = useRef(onError);
  failed.current = onError;

  useEffect(
    () =>
      path === undefined
        ? undefined
        : showPicture(files, path, setUrl, () => failed.current?.()),
    [files, path],
  );

  return url;
};

/** Read `path` and hand `show` its URL. Returns what undoes it. */
const showPicture = (
  files: Files,
  path: string,
  show: (url: string | undefined) => void,
  fail: () => void,
): (() => void) => {
  // Set once read; `current` drops a read that finishes after the undo.
  let made: string | undefined;
  let current = true;
  files
    .read(path)
    .then((read) => {
      read.match({
        Err: (error) => {
          log.error(`cannot read the picture ${path}`, error);
          if (current) {
            fail();
          }
        },
        Ok: (bytes) => {
          if (current) {
            made = URL.createObjectURL(new Blob([new Uint8Array(bytes)]));
            show(made);
          }
        },
      });
    })
    .catch((error: unknown) => {
      log.error(`cannot read the picture ${path}`, error);
    });
  return () => {
    current = false;
    show(undefined);
    if (made !== undefined) {
      URL.revokeObjectURL(made);
    }
  };
};
