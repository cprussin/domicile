import { logger } from "@domicile-desktop/sdk/logger";
import { useEffect, useRef, useState } from "react";

import type { AppSearch } from "./app-search";
import type { FoundApps } from "./found-apps";

const log = logger("launcher");

/** The result before the first read has finished. */
const NOTHING: FoundApps = { apps: [], bookmarks: [] };

/**
 * The applications and bookmarks for the launcher's empty query, read before
 * it opens.
 *
 * Read at startup and on every close, not on open, so rows don't shift in
 * after the panel appears. What is installed is reread on open too, so typing
 * finds an app installed since the last close. Nothing is read while the
 * desktop is locked, when it refuses.
 */
export const useOpeningApps = (
  { opening, reread }: Pick<AppSearch, "opening" | "reread">,
  { locked, open }: { locked: boolean; open: boolean },
): FoundApps => {
  const [found, setFound] = useState<FoundApps>(NOTHING);
  // Request counter, so an older answer never replaces a newer one. Not an
  // effect cleanup, because opening the launcher must not cancel the read
  // made on close.
  const latest = useRef(0);

  useEffect(() => {
    if (!(open || locked)) {
      latest.current += 1;
      const ask = latest.current;
      opening()
        .then(({ apps, bookmarks }) => {
          if (ask === latest.current) {
            setFound({ apps, bookmarks });
          }
        })
        .catch((error: unknown) => {
          log.error("Could not read the installed applications", error);
        });
    }
  }, [opening, open, locked]);

  useEffect(() => {
    if (open && !locked) {
      reread().catch((error: unknown) => {
        log.error("Could not reread the installed applications", error);
      });
    }
  }, [reread, open, locked]);

  return found;
};
