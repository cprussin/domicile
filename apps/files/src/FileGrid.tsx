import { memo } from "react";

import { css } from "../styled-system/css";
import { grid } from "../styled-system/patterns";
import { DROPPING } from "./drop-props";
import type { Caret } from "./EntryName";
import { EntryName } from "./EntryName";
import type { Entry } from "./entry";
import type { FilesProps } from "./Files";
import type { Search } from "./Found";
import { Whereabouts } from "./Found";
import type { FileAct } from "./file-act";
import { CURSOR, optionProps } from "./file-act";
import { Thumb, ThumbSize } from "./Thumb";
import type { Thumbnails } from "./thumbnails";

/** The files as tiles: a picture over a name. */
export const FileGrid = ({
  act,
  entries,
  focusable,
  naming,
  paths,
  search,
  thumbnails,
}: FilesProps) => (
  <div
    aria-label="Files"
    aria-multiselectable
    className={gridStyles}
    role="listbox"
  >
    {entries.map((entry) => (
      <Tile
        act={act}
        entry={entry}
        focusable={entry.path === focusable}
        key={entry.path}
        naming={entry.path === naming?.path ? naming.caret : undefined}
        picked={paths.has(entry.path)}
        search={search}
        thumbnails={thumbnails}
      />
    ))}
  </div>
);

type TileProps = {
  act: FileAct;
  entry: Entry;
  focusable: boolean;
  naming: Caret | undefined;
  picked: boolean;
  search: Search | undefined;
  thumbnails: Thumbnails;
};

const Tile = memo(
  ({
    act,
    entry,
    focusable,
    naming,
    picked,
    search,
    thumbnails,
  }: TileProps) => (
    <div
      className={tileStyles}
      {...optionProps(
        entry,
        { focusable, naming: naming !== undefined, picked },
        act,
      )}
    >
      <span className={pictureStyles}>
        <Thumb entry={entry} size={ThumbSize.Tile} thumbnails={thumbnails} />
      </span>
      <span className={nameStyles}>
        <EntryName entry={entry} naming={naming} onName={act.onName} />
        {search !== undefined && <Whereabouts entry={entry} search={search} />}
      </span>
    </div>
  ),
);

const gridStyles = grid({
  alignItems: "start",
  gap: 2,
  gridTemplateColumns: "repeat(auto-fill, minmax({spacing.33}, 1fr))",
});

const tileStyles = css({
  ...CURSOR,
  ...DROPPING,
  "&:hover:not([aria-selected=true])": { backgroundColor: "fillSubtle" },
  "&[aria-selected=true]": { backgroundColor: "accentTint" },
  borderRadius: "xl",
  // Only the tiles in sight are laid out and drawn.
  containIntrinsicBlockSize: "auto {spacing.39}",
  contentVisibility: "auto",
  cursor: "default",
  display: "grid",
  fontSize: "ui",
  gap: 2,
  padding: 2.5,
});

const pictureStyles = css({
  blockSize: 24,
  display: "grid",
  placeItems: "center",
});

const nameStyles = css({
  lineClamp: 2,
  lineHeight: "tight",
  minBlockSize: 8,
  overflowWrap: "anywhere",
  textAlign: "center",
});
