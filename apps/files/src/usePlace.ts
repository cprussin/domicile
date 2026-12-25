import type { Folders } from "@domicile-desktop/sdk-component-library/folders";
import { useEffect, useMemo, useState } from "react";

import type { FilesService } from "./files-service";
import { followPlace } from "./follow-place";
import type { Held } from "./load-place";
import { foldersOf, loadPlace } from "./load-place";
import type { Place } from "./place";
import { PlaceKind } from "./place";

/** The least time between two loads of a place. */
const PAUSE_MS = 250;

const NONE: readonly string[] = [];

export enum ContentsKind {
  Loading,
  Listed,
  Unreadable,
}

export const Contents = {
  Listed: (held: Held) => ({ held, kind: ContentsKind.Listed as const }),
  Loading: () => ({ kind: ContentsKind.Loading as const }),
  Unreadable: (error: unknown) => ({
    error,
    kind: ContentsKind.Unreadable as const,
  }),
};

export type Contents = ReturnType<(typeof Contents)[keyof typeof Contents]>;

type Options = {
  clock: () => number;
  folders: Pick<Folders, "watch">;
  home: string;
  place: Place;
  service: FilesService;
  /** The user's folders, which Recent looks in. */
  userFolders: readonly string[];
};

/** What `place` holds, kept up to date while it is shown. */
export const usePlace = ({
  clock,
  folders,
  home,
  place,
  service,
  userFolders,
}: Options): Contents => {
  // Only Recent loads again when they are found.
  const searched = place.kind === PlaceKind.Recent ? userFolders : NONE;
  const [shown, setShown] = useState<{ contents: Contents; place: Place }>();
  useEffect(
    () =>
      followPlace({
        folders: foldersOf(place, { home, userFolders: searched }),
        load: () =>
          loadPlace(service, place, { home, userFolders: searched }, clock()),
        onFailure: (error) => {
          setShown({ contents: Contents.Unreadable(error), place });
        },
        onLoaded: (held) => {
          setShown({ contents: Contents.Listed(held), place });
        },
        pause: () =>
          new Promise((resolve) => {
            setTimeout(resolve, PAUSE_MS);
          }),
        watch: folders.watch,
      }),
    [clock, folders, home, place, searched, service],
  );
  return useMemo(
    () => (shown?.place === place ? shown.contents : Contents.Loading()),
    [place, shown],
  );
};
