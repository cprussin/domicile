// What a place holds, from the files service.

import { pathIn } from "@domicile-desktop/sdk-component-library/path-in";
import type { Entry } from "./entry";
import { EntryKind, entryOf, trashedEntryOf, visible } from "./entry";
import type { FilesService } from "./files-service";
import type { Place } from "./place";
import { PlaceKind } from "./place";

/** How far back Recent goes. */
const RECENT_MS = 30 * 24 * 60 * 60 * 1000;

/** The most files Recent lists. */
const RECENT_FILES = 60;

export type Held = {
  entries: readonly Entry[];
  /** How many more items have names that can't be shown. */
  unnamed: number;
  /** The folders whose changes change this. */
  folders: readonly string[];
};

/** The folders Recent looks in: the home, but for its other folders. */
export type UserPlaces = { home: string; userFolders: readonly string[] };

/** The folders `place` is in, as far as is known before it is loaded. */
export const foldersOf = (
  place: Place,
  { home, userFolders }: UserPlaces,
): readonly string[] => {
  switch (place.kind) {
    case PlaceKind.Folder: {
      return [place.path];
    }
    case PlaceKind.Recent: {
      return [home, ...userFolders];
    }
    case PlaceKind.Trash: {
      return [];
    }
  }
};

/** What `place` holds at `now`. Rejects when it can't be read. */
export const loadPlace = async (
  service: FilesService,
  place: Place,
  places: UserPlaces,
  now: number,
): Promise<Held> => {
  switch (place.kind) {
    case PlaceKind.Folder: {
      const { entries, unnamed } = await listed(service, place.path);
      return { entries, folders: foldersOf(place, places), unnamed };
    }
    case PlaceKind.Recent: {
      return {
        entries: await recent(service, places, now - RECENT_MS),
        folders: foldersOf(place, places),
        unnamed: 0,
      };
    }
    case PlaceKind.Trash: {
      const { folders, items, unnamed } = await service.listTrash();
      return { entries: items.map(trashedEntryOf), folders, unnamed };
    }
  }
};

const listed = async (service: FilesService, folder: string) => {
  const { items, unnamed } = await service.list(folder);
  return {
    entries: items.map((item) => entryOf(pathIn(folder, item.name), item)),
    unnamed,
  };
};

/** The files changed since `since` loose in the home or in a user folder. */
const recent = async (
  service: FilesService,
  { home, userFolders }: UserPlaces,
  since: number,
): Promise<readonly Entry[]> => {
  const found = await Promise.all([
    listed(service, home).then(({ entries }) =>
      visible(entries, false).filter(({ changed }) => (changed ?? 0) >= since),
    ),
    ...userFolders.map(async (folder) => {
      const hits: Entry[] = [];
      await service.search(
        folder,
        { changed_since_ms: since, endings: [], text: "" },
        (more) => {
          hits.push(...more.map(({ item, path }) => entryOf(path, item)));
        },
      ).done;
      return hits;
    }),
  ]);
  return found
    .flat()
    .filter(({ kind }) => kind === EntryKind.File)
    .toSorted((one, other) => (other.changed ?? 0) - (one.changed ?? 0))
    .slice(0, RECENT_FILES);
};
