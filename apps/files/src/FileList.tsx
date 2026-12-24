import { byteSize } from "@domicile-desktop/sdk-component-library/byte-size";
import { memo } from "react";

import { css, cx } from "../styled-system/css";
import { DROPPING } from "./drop-props";
import type { Caret } from "./EntryName";
import { EntryName } from "./EntryName";
import type { Entry } from "./entry";
import { EntryKind, kindOf, Sort } from "./entry";
import type { FilesProps } from "./Files";
import type { Search } from "./Found";
import { Reason } from "./Found";
import type { FileAct } from "./file-act";
import { CURSOR, optionProps } from "./file-act";
import { Thumb, ThumbSize } from "./Thumb";
import type { Thumbnails } from "./thumbnails";
import { when } from "./when";

/** The columns, and how pressing each sorts. */
const COLUMNS = [
  { label: "Name", sort: Sort.Name },
  { label: "Changed", sort: Sort.Newest },
  { label: "Size", sort: Sort.Largest },
  { label: "Kind", sort: Sort.Kind },
] as const;

type Props = FilesProps & {
  now: number;
  onSort: (sort: Sort) => void;
  sort: Sort;
};

/** The files as rows, under columns that sort them. */
export const FileList = ({
  act,
  entries,
  focusable,
  naming,
  now,
  onSort,
  paths,
  search,
  sort,
  thumbnails,
}: Props) => (
  <div className={listStyles}>
    <div className={cx(columnStyles, headStyles)} data-head="">
      {COLUMNS.map((column) => (
        <button
          aria-pressed={column.sort === sort}
          className={columnHeadStyles}
          data-column={column.label}
          key={column.label}
          onClick={(event) => {
            event.stopPropagation();
            onSort(column.sort);
          }}
          type="button"
        >
          {column.label}
        </button>
      ))}
    </div>
    <div aria-label="Files" aria-multiselectable role="listbox">
      {entries.map((entry) => (
        <Row
          act={act}
          entry={entry}
          focusable={entry.path === focusable}
          key={entry.path}
          naming={entry.path === naming?.path ? naming.caret : undefined}
          now={now}
          picked={paths.has(entry.path)}
          search={search}
          thumbnails={thumbnails}
        />
      ))}
    </div>
  </div>
);

type RowProps = {
  act: FileAct;
  entry: Entry;
  focusable: boolean;
  naming: Caret | undefined;
  now: number;
  picked: boolean;
  search: Search | undefined;
  thumbnails: Thumbnails;
};

const Row = memo(
  ({
    act,
    entry,
    focusable,
    naming,
    now,
    picked,
    search,
    thumbnails,
  }: RowProps) => (
    <div
      className={cx(columnStyles, rowStyles)}
      {...optionProps(
        entry,
        { focusable, naming: naming !== undefined, picked },
        act,
      )}
    >
      <span className={nameStyles}>
        <Thumb entry={entry} size={ThumbSize.Row} thumbnails={thumbnails} />
        <span className={cutStyles}>
          <EntryName
            entry={entry}
            naming={naming}
            onName={act.onName}
            words={search?.words}
          />
          {search !== undefined && <Reason entry={entry} search={search} />}
        </span>
      </span>
      <span className={cx(cutStyles, detailStyles)}>
        {entry.changed === undefined ? "" : when(entry.changed, now)}
      </span>
      <span className={detailStyles} data-column="Size">
        {entry.kind === EntryKind.File ? byteSize(entry.size) : ""}
      </span>
      <span className={cx(cutStyles, detailStyles)}>{kindOf(entry)}</span>
    </div>
  ),
);

/** Too narrow for more than the name and when it changed. */
const SNUG = "@container list (max-width: 40rem)";

const listStyles = css({
  containerName: "list",
  containerType: "inline-size",
  fontSize: "ui",
});

const columnStyles = css({
  [SNUG]: {
    "& > :nth-child(n + 3)": { display: "none" },
    gridTemplateColumns: "minmax(0, 1fr) {spacing.36}",
  },
  "& > [data-column=Size]": { textAlign: "end" },
  alignItems: "center",
  columnGap: 4,
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr) {spacing.36} {spacing.20} {spacing.32}",
  paddingInline: 3,
});

const headStyles = css({
  backgroundColor: "page",
  blockSize: 8,
  borderBlockEnd: "1px solid {colors.divider}",
  insetBlockStart: 0,
  position: "sticky",
  zIndex: 1,
});

const columnHeadStyles = css({
  _focusVisible: { outline: "{spacing.0.5} solid {colors.accent}" },
  "&[aria-pressed=true]": { color: "foreground", fontWeight: "medium" },
  backgroundColor: "transparent",
  borderRadius: "sm",
  borderStyle: "none",
  color: { _hover: "foreground", base: "muted" },
  cursor: "pointer",
  font: "inherit",
  padding: 0,
  textAlign: "start",
});

const rowStyles = css({
  ...CURSOR,
  ...DROPPING,
  "&:hover:not([aria-selected=true])": { backgroundColor: "fillSubtle" },
  "&[aria-selected=true]": { backgroundColor: "accentTint" },
  borderRadius: "lg",
  // Only the rows in sight are laid out and drawn.
  containIntrinsicBlockSize: "auto {spacing.10}",
  contentVisibility: "auto",
  cursor: "default",
  marginBlockStart: 0.5,
  minBlockSize: 10,
});

const nameStyles = css({
  alignItems: "center",
  display: "flex",
  gap: 3,
  minInlineSize: 0,
});

const cutStyles = css({
  minInlineSize: 0,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
});

const detailStyles = css({
  color: "muted",
  fontVariantNumeric: "tabular-nums",
});
