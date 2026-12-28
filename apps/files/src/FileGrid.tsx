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
import { useInWindow } from "./useInWindow";

/** The files as tiles: a picture over a name. */
export const FileGrid = ({
  act,
  entries,
  focusable,
  naming,
  paths,
  scroller,
  search,
  thumbnails,
}: FilesProps) => {
  const { props, shown } = useInWindow({
    entries,
    focusable,
    guess: TILES,
    naming: naming !== undefined,
    // The lines words are in make some rows taller.
    same: search === undefined,
    scroller,
  });
  return (
    <div
      aria-label="Files"
      aria-multiselectable
      className={gridStyles}
      role="listbox"
      {...props}
    >
      {shown.map(({ entry, index }) => (
        <Tile
          act={act}
          count={index === undefined ? undefined : entries.length}
          entry={entry}
          focusable={entry.path === focusable}
          index={index}
          key={entry.path}
          naming={entry.path === naming?.path ? naming.caret : undefined}
          picked={paths.has(entry.path)}
          search={search}
          thumbnails={thumbnails}
        />
      ))}
    </div>
  );
};

/** Until the tiles can be measured. */
const TILES = { columns: 4, pitch: 165 };

type TileProps = {
  act: FileAct;
  count: number | undefined;
  entry: Entry;
  focusable: boolean;
  index: number | undefined;
  naming: Caret | undefined;
  picked: boolean;
  search: Search | undefined;
  thumbnails: Thumbnails;
};

const Tile = memo(
  ({
    act,
    count,
    entry,
    focusable,
    index,
    naming,
    picked,
    search,
    thumbnails,
  }: TileProps) => (
    <div
      className={tileStyles}
      {...optionProps(
        entry,
        { count, focusable, index, naming: naming !== undefined, picked },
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
  "[data-from] > &": { contentVisibility: "visible" },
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
  minBlockSize: "2lh",
  overflowWrap: "anywhere",
  textAlign: "center",
});
