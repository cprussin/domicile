import { useEffect, useState } from "react";

import type { Entry } from "./entry";
import { foundEntryOf } from "./entry";
import type { FilesService } from "./files-service";
import type { Query } from "./files-wire-types";
import type { Sought } from "./search";
import { isSearch, queryOf } from "./search";
import { Contents } from "./usePlace";

/** How long typing pauses before it searches. */
const PAUSE_MS = 150;

export type Finds = {
  contents: Contents;
  /** Whether there may be more than these. */
  more: boolean;
};

type Options = {
  clock: () => number;
  /** Where it looks, folders in it too. */
  folder: string;
  service: Pick<FilesService, "search">;
  /** Another object, even of the same, looks again. */
  sought: Sought;
};

/**
 * What `sought` finds, or `undefined` when it is no search. The last finds
 * stay until there are others.
 */
export const useSearch = ({
  clock,
  folder,
  service,
  sought,
}: Options): Finds | undefined => {
  const [finds, setFinds] = useState<Finds | undefined>(undefined);
  useEffect(() => {
    if (isSearch(sought)) {
      let stop: (() => void) | undefined;
      const timer = setTimeout(() => {
        stop = search(service, folder, queryOf(sought, clock()), setFinds);
      }, PAUSE_MS);
      return () => {
        clearTimeout(timer);
        stop?.();
      };
    } else {
      setFinds(undefined);
      return undefined;
    }
  }, [clock, folder, service, sought]);
  return isSearch(sought)
    ? (finds ?? { contents: Contents.Loading(), more: true })
    : undefined;
};

/** Searches `folder`, telling the finds so far until stopped. */
const search = (
  service: Options["service"],
  folder: string,
  query: Query,
  onFinds: (finds: Finds) => void,
): (() => void) => {
  let stopped = false;
  let entries: readonly Entry[] = [];
  const tell = (finds: Finds) => {
    if (!stopped) {
      onFinds(finds);
    }
  };
  const listed = () => Contents.Listed({ entries, folders: [], unnamed: 0 });
  const { cancel, done } = service.search(folder, query, (hits) => {
    entries = [...entries, ...hits.map(foundEntryOf)];
    tell({ contents: listed(), more: true });
  });
  done.then(
    (all) => {
      tell({ contents: listed(), more: !all });
    },
    (error: unknown) => {
      tell({ contents: Contents.Unreadable(error), more: false });
    },
  );
  return () => {
    stopped = true;
    cancel();
  };
};
