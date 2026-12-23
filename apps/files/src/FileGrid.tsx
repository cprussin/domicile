import { memo } from "react";

import { css } from "../styled-system/css";
import { grid } from "../styled-system/patterns";
import { EntryIcon } from "./EntryIcon";
import type { Entry } from "./entry";
import type { FilesProps } from "./Files";
import type { FileAct } from "./file-act";
import { optionProps } from "./file-act";

/** The size of a file's icon, in pixels. */
const ICON_SIZE = 76;

/** The files as tiles: a picture over a name. */
export const FileGrid = ({ act, entries, focusable, paths }: FilesProps) => (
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
        picked={paths.has(entry.path)}
      />
    ))}
  </div>
);

type TileProps = {
  act: FileAct;
  entry: Entry;
  focusable: boolean;
  picked: boolean;
};

const Tile = memo(({ act, entry, focusable, picked }: TileProps) => (
  <div
    className={tileStyles}
    {...optionProps(entry, { focusable, picked }, act)}
  >
    <span className={pictureStyles}>
      <EntryIcon entry={entry} size={ICON_SIZE} />
    </span>
    <span className={nameStyles}>{entry.name}</span>
  </div>
));

const gridStyles = grid({
  alignItems: "start",
  gap: 2,
  gridTemplateColumns: "repeat(auto-fill, minmax({spacing.33}, 1fr))",
});

const tileStyles = css({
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
  outlineStyle: "none",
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
