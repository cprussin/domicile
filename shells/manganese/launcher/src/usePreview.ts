import type { FilePreview } from "@domicile-desktop/sdk/file-preview";
import { logger } from "@domicile-desktop/sdk/logger";
import { useEffect, useState } from "react";

const log = logger("launcher");

/**
 * The preview of `path`, or `undefined` until it is read.
 *
 * Answers for a stale path are dropped, since they can arrive out of order.
 */
export const usePreview = (
  preview: (path: string) => Promise<FilePreview>,
  path: string,
): FilePreview | undefined => {
  const [shown, setShown] = useState<
    { path: string; preview: FilePreview } | undefined
  >(undefined);

  useEffect(() => {
    let current = true;
    preview(path)
      .then((answer) => {
        if (current) {
          setShown({ path, preview: answer });
        }
      })
      .catch((error: unknown) => {
        log.error("A file could not be previewed", error);
      });
    return () => {
      current = false;
    };
  }, [preview, path]);

  // Keyed on the path, so the previous row's preview isn't shown while the
  // new one loads.
  return shown?.path === path ? shown.preview : undefined;
};
