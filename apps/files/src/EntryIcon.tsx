import { fileGlyphOf } from "@domicile-desktop/sdk-component-library/file-glyphs";
import { fileKindOf } from "@domicile-desktop/sdk-component-library/file-kind";
import { FileDashedIcon } from "@phosphor-icons/react/dist/ssr/FileDashed";
import { FolderIcon } from "@phosphor-icons/react/dist/ssr/Folder";
import { GearIcon } from "@phosphor-icons/react/dist/ssr/Gear";

import { css } from "../styled-system/css";
import type { Entry } from "./entry";
import { EntryKind } from "./entry";

type Props = { entry: Entry; size: number };

/** What an entry is, as an icon. */
export const EntryIcon = ({ entry, size }: Props) => {
  const Glyph = glyphOf(entry);
  const isFolder = entry.kind === EntryKind.Folder;
  return (
    <span
      aria-hidden
      className={iconStyles}
      data-folder={isFolder ? "" : undefined}
    >
      <Glyph size={size} weight={isFolder ? "fill" : "duotone"} />
    </span>
  );
};

const glyphOf = ({ kind, name }: Entry): typeof FolderIcon => {
  switch (kind) {
    case EntryKind.File: {
      return fileGlyphOf(fileKindOf(name));
    }
    case EntryKind.Folder: {
      return FolderIcon;
    }
    case EntryKind.BrokenLink: {
      return FileDashedIcon;
    }
    case EntryKind.Special: {
      return GearIcon;
    }
  }
};

const iconStyles = css({
  "&[data-folder]": { color: "accent" },
  color: "muted",
  display: "grid",
  flexShrink: 0,
  placeItems: "center",
});
