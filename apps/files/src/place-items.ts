// The places the sidebar and the narrow window's menu offer.

import { USER_FOLDER_GLYPHS } from "@domicile-desktop/sdk-component-library/file-glyphs";
import type { UserPlace } from "@domicile-desktop/sdk-component-library/user-folders";
import type { Icon } from "@phosphor-icons/react";
import { ClockIcon } from "@phosphor-icons/react/dist/ssr/Clock";
import { FolderIcon } from "@phosphor-icons/react/dist/ssr/Folder";
import { HardDrivesIcon } from "@phosphor-icons/react/dist/ssr/HardDrives";
import { HouseIcon } from "@phosphor-icons/react/dist/ssr/House";
import { LockIcon } from "@phosphor-icons/react/dist/ssr/Lock";
import { TrashIcon } from "@phosphor-icons/react/dist/ssr/Trash";

import type { Drive } from "./drives";
import { folderOf, nameOf, Place } from "./place";

export type PlaceItem = {
  /** The drive it is, if one. */
  drive?: Drive;
  icon: Icon;
  label: string;
  /** Whether the user pinned it. */
  pinned?: true;
  /** Where it goes: nowhere for a drive not yet mounted. */
  place: Place | undefined;
};

/** What tells `item` from the others: two folders can have one name. */
export const keyOf = (item: PlaceItem): string =>
  item.drive?.id ?? pinOf(item) ?? item.label;

/** The path of `item`, if the user pinned it. */
export const pinOf = ({ pinned, place }: PlaceItem): string | undefined =>
  pinned === true && place !== undefined ? folderOf(place) : undefined;

/** The places in the groups they show in. */
export const placeItems = (
  home: string,
  userFolders: readonly UserPlace[],
  drives: readonly Drive[],
  pinned: readonly string[],
): readonly (readonly PlaceItem[])[] => [
  [
    { icon: ClockIcon, label: "Recent", place: Place.Recent() },
    { icon: HouseIcon, label: "Home", place: Place.Folder(home) },
    ...userFolders.map(({ folder, path }) => ({
      icon: USER_FOLDER_GLYPHS[folder],
      label: nameOf(path),
      place: Place.Folder(path),
    })),
    ...pinned
      .filter(
        (path) =>
          path !== home && !userFolders.some((folder) => folder.path === path),
      )
      .map((path) => ({
        icon: FolderIcon,
        label: nameOf(path),
        pinned: true as const,
        place: Place.Folder(path),
      })),
  ],
  ...(drives.length === 0
    ? []
    : [
        drives.map((drive) => ({
          drive,
          icon: drive.locked ? LockIcon : HardDrivesIcon,
          label: drive.name,
          place:
            drive.path === undefined ? undefined : Place.Folder(drive.path),
        })),
      ]),
  [{ icon: TrashIcon, label: "Trash", place: Place.Trash() }],
];
