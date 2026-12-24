import { Button } from "@domicile-desktop/sdk-component-library/Button";
import type { Point } from "@domicile-desktop/sdk-component-library/ContextMenu";
import type { DragEvent, MouseEvent } from "react";

import { css } from "../styled-system/css";
import { grid } from "../styled-system/patterns";
import type { Page } from "./documents";
import { PagePicture } from "./PagePicture";
import type { PageFiles } from "./page-files";

export type PageTileProps = {
  files: PageFiles;
  page: Page;
  /** Its place in its document, from 1. */
  number: number;
  /** What a page is called here: "page" or "picture". */
  noun: string;
  picked: boolean;
  thumbnail: string | undefined;
  /** Whether what is dragged would land before it. */
  isTarget: boolean;
  onPick: (event: MouseEvent) => void;
  onOpen: () => void;
  onMenu: (at: Point) => void;
  /** Starts a document at this page, if it can. */
  onSplit: (() => void) | undefined;
  onFocus: () => void;
  onDragStart: (event: DragEvent) => void;
  onDragEnd: () => void;
  onDragOver: (event: DragEvent) => void;
  onDrop: (event: DragEvent) => void;
};

/** One page among the others: picked, opened, dragged and right-clicked. */
export const PageTile = ({
  files,
  isTarget,
  noun,
  number,
  onDragEnd,
  onDragOver,
  onDragStart,
  onDrop,
  onFocus,
  onMenu,
  onOpen,
  onPick,
  onSplit,
  page,
  picked,
  thumbnail,
}: PageTileProps) => (
  // biome-ignore lint/a11y/noNoninteractiveElementInteractions: the menus move pages without a drag
  // biome-ignore lint/a11y/noStaticElementInteractions: the menus move pages without a drag
  <div
    className={tileStyles}
    data-target={isTarget ? "" : undefined}
    draggable
    onDragEnd={onDragEnd}
    onDragOver={onDragOver}
    onDragStart={onDragStart}
    onDrop={onDrop}
    onFocus={onFocus}
  >
    <button
      aria-label={`${noun} ${String(number)}`.replace(/^./u, (first) =>
        first.toUpperCase(),
      )}
      aria-pressed={picked}
      className={buttonStyles}
      data-page=""
      onClick={onPick}
      onContextMenu={(event) => {
        event.preventDefault();
        const { bottom, left, right, top } =
          event.currentTarget.getBoundingClientRect();
        // The menu key gives no place, so it opens on the page's middle.
        onMenu(
          event.clientX === 0 && event.clientY === 0
            ? { x: (left + right) / 2, y: (top + bottom) / 2 }
            : { x: event.clientX, y: event.clientY },
        );
      }}
      onDoubleClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          onOpen();
        }
      }}
      type="button"
    >
      <PagePicture files={files} page={page} path={thumbnail} />
    </button>
    <span aria-hidden className={numberStyles}>
      {number}
    </span>
    {onSplit !== undefined && (
      <span className={splitStyles} data-split="">
        <Button
          label={`Split here, at ${noun} ${String(number)}`}
          onClick={onSplit}
          size="xs"
          variant="ghost"
        >
          Split here
        </Button>
      </span>
    )}
  </div>
);

const tileStyles = grid({
  "& [data-split]": { opacity: 0 },
  "&:hover [data-split], & [data-split]:focus-within": { opacity: 1 },
  "&[data-target]::before": {
    backgroundColor: "accent",
    borderRadius: "full",
    content: '""',
    inlineSize: 1,
    insetBlock: 0,
    insetInlineStart: -2.5,
    position: "absolute",
  },
  gap: 1,
  justifyItems: "center",
  minInlineSize: 0,
  position: "relative",
});

const buttonStyles = css({
  _focusVisible: { outline: "{spacing.0.5} solid {colors.accent}" },
  _hover: { backgroundColor: "fill" },
  "&[aria-pressed=true]": {
    backgroundColor: "accentTint",
    outline: "{spacing.0.5} solid {colors.accent}",
  },
  // A second ring, as one alone says the page is picked.
  "&[aria-pressed=true]:focus-visible": {
    boxShadow: "inset 0 0 0 {spacing.0.5} {colors.accent}",
    outlineOffset: 0.5,
  },
  aspectRatio: "0.82",
  background: "none",
  borderRadius: "lg",
  borderStyle: "none",
  containerType: "size",
  cursor: "pointer",
  display: "grid",
  inlineSize: "100%",
  padding: 2.5,
  placeItems: "center",
});

const numberStyles = css({
  color: "muted",
  fontSize: "xs",
  fontVariantNumeric: "tabular-nums",
});

const splitStyles = css({
  backgroundColor: "raised",
  borderRadius: "md",
  boxShadow: "lifted",
  insetBlockStart: 1.5,
  insetInlineStart: 1.5,
  position: "absolute",
  transition: "opacity {durations.fast}",
});
