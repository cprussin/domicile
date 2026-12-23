// The places the sidebar and the narrow window's menu offer.

import { USER_FOLDER_GLYPHS } from "@domicile-desktop/sdk-component-library/file-glyphs";
import type { UserPlace } from "@domicile-desktop/sdk-component-library/user-folders";
import type { Icon } from "@phosphor-icons/react";
import { ClockIcon } from "@phosphor-icons/react/dist/ssr/Clock";
import { HardDrivesIcon } from "@phosphor-icons/react/dist/ssr/HardDrives";
import { HouseIcon } from "@phosphor-icons/react/dist/ssr/House";
import { TrashIcon } from "@phosphor-icons/react/dist/ssr/Trash";

import type { Drive } from "./drives";
import { nameOf, Place } from "./place";

export type PlaceItem = {
  /** The drive it is, if one. */
  drive?: Drive;
  icon: Icon;
  label: string;
  /** Where it goes: nowhere for a drive not yet mounted. */
  place: Place | undefined;
};

/** The places in the groups they show in. */
export const placeItems = (
  home: string,
  userFolders: readonly UserPlace[],
  drives: readonly Drive[],
): readonly (readonly PlaceItem[])[] => [
  [
    { icon: ClockIcon, label: "Recent", place: Place.Recent() },
    { icon: HouseIcon, label: "Home", place: Place.Folder(home) },
    ...userFolders.map(({ folder, path }) => ({
      icon: USER_FOLDER_GLYPHS[folder],
      label: nameOf(path),
      place: Place.Folder(path),
    })),
  ],
  ...(drives.length === 0
    ? []
    : [
        drives.map((drive) => ({
          drive,
          icon: HardDrivesIcon,
          label: drive.name,
          place:
            drive.path === undefined ? undefined : Place.Folder(drive.path),
        })),
      ]),
  [{ icon: TrashIcon, label: "Trash", place: Place.Trash() }],
];
