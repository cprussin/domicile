// The places the sidebar and the narrow window's menu offer.

import { USER_FOLDER_GLYPHS } from "@domicile-desktop/sdk-component-library/file-glyphs";
import type { UserPlace } from "@domicile-desktop/sdk-component-library/user-folders";
import type { Icon } from "@phosphor-icons/react";
import { ClockIcon } from "@phosphor-icons/react/dist/ssr/Clock";
import { HouseIcon } from "@phosphor-icons/react/dist/ssr/House";
import { TrashIcon } from "@phosphor-icons/react/dist/ssr/Trash";

import { nameOf, Place } from "./place";

export type PlaceItem = { icon: Icon; label: string; place: Place };

/** The places in the groups they show in. */
export const placeItems = (
  home: string,
  userFolders: readonly UserPlace[],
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
  [{ icon: TrashIcon, label: "Trash", place: Place.Trash() }],
];
