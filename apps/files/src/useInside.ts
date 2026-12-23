import { useEffect, useState } from "react";

import type { Entry } from "./entry";
import type { Inside, PreviewFiles } from "./inside";
import { readInside } from "./inside";

export enum ReadKind {
  Reading,
  Read,
  Unreadable,
}

export const Read = {
  Read: (inside: Inside) => ({ inside, kind: ReadKind.Read as const }),
  Reading: () => ({ kind: ReadKind.Reading as const }),
  Unreadable: () => ({ kind: ReadKind.Unreadable as const }),
};

export type Read = ReturnType<(typeof Read)[keyof typeof Read]>;

/** What is inside `entry`, read again when it changes. */
export const useInside = (files: PreviewFiles, entry: Entry): Read => {
  const [read, setRead] = useState<Read>(Read.Reading);
  const { changed, kind, name, path, size, was } = entry;
  useEffect(() => {
    const stop = new AbortController();
    readInside(
      files,
      { changed, kind, line: undefined, name, path, size, was },
      stop.signal,
    ).then(
      (inside) => {
        if (inside !== undefined && !stop.signal.aborted) {
          setRead(Read.Read(inside));
        }
      },
      (error: unknown) => {
        if (!stop.signal.aborted) {
          // biome-ignore lint/suspicious/noConsole: the preview leaves out why
          console.error(`cannot preview ${path}`, error);
          setRead(Read.Unreadable());
        }
      },
    );
    return () => {
      stop.abort();
    };
  }, [changed, files, kind, name, path, size, was]);
  return read;
};
