import {
  FileKind,
  fileKindOf,
} from "@domicile-desktop/sdk-component-library/file-kind";
import { PlayIcon } from "@phosphor-icons/react/dist/ssr/Play";

import { css } from "../styled-system/css";
import { drawFrame } from "./draw-thumbnail";
import { EntryIcon } from "./EntryIcon";
import type { Entry } from "./entry";
import type { Thumbnail, Thumbnails } from "./thumbnails";
import { ThumbnailKind } from "./thumbnails";
import { useObjectUrl } from "./useObjectUrl";
import { useThumbnail } from "./useThumbnail";

export enum ThumbSize {
  Row = "row",
  Tile = "tile",
  /** In the preview, until the file itself shows. */
  Large = "large",
}

/** Each size's icon, in pixels. */
const ICON_SIZES: Record<ThumbSize, number> = {
  [ThumbSize.Row]: 22,
  [ThumbSize.Tile]: 76,
  [ThumbSize.Large]: 128,
};

/** How far into a video its frame is, in seconds: past a fade in. */
const FRAME_AT = 1;

type Props = { entry: Entry; size: ThumbSize; thumbnails: Thumbnails };

/** A file as a small picture of it, or its icon. */
export const Thumb = ({ entry, size, thumbnails }: Props) => {
  const { keep, ref, shown } = useThumbnail(thumbnails, entry);
  return (
    <span aria-hidden className={thumbStyles} data-size={size} ref={ref}>
      <Drawn entry={entry} onFrame={keep} shown={shown} size={size} />
    </span>
  );
};

const Drawn = ({
  entry,
  onFrame,
  shown,
  size,
}: Omit<Props, "thumbnails"> & {
  onFrame: (picture: string, changed: number) => void;
  shown: Thumbnail | undefined;
}) => {
  switch (shown?.kind) {
    case undefined: {
      return <EntryIcon entry={entry} size={ICON_SIZES[size]} />;
    }
    case ThumbnailKind.Page: {
      return size === ThumbSize.Row ? (
        <EntryIcon entry={entry} size={ICON_SIZES[size]} />
      ) : (
        <span className={pageStyles}>
          <span
            className={pageTextStyles}
            data-code={
              fileKindOf(entry.name) === FileKind.Code ? "" : undefined
            }
          >
            {shown.text}
          </span>
        </span>
      );
    }
    case ThumbnailKind.Video: {
      return (
        <>
          <EntryIcon entry={entry} size={ICON_SIZES[size]} />
          <VideoFrame
            file={shown.file}
            onFrame={(picture) => {
              onFrame(picture, shown.changed);
            }}
          />
        </>
      );
    }
    case ThumbnailKind.Picture: {
      return (
        <>
          <img
            alt=""
            className={pictureStyles}
            data-size={size}
            draggable={false}
            src={shown.url}
          />
          {fileKindOf(entry.name) === FileKind.Video &&
            size !== ThumbSize.Row && (
              <span className={playStyles}>
                <PlayIcon size={12} weight="fill" />
              </span>
            )}
        </>
      );
    }
  }
};

/** Plays none of `file`: it gives a frame from near its start, if it has one. */
const VideoFrame = ({
  file,
  onFrame,
}: {
  file: Blob;
  onFrame: (picture: string) => void;
}) => {
  const url = useObjectUrl(file);
  return (
    url !== undefined && (
      <video
        className={frameStyles}
        muted
        onLoadedData={({ currentTarget }) => {
          currentTarget.currentTime = Math.min(
            FRAME_AT,
            currentTarget.duration / 2,
          );
        }}
        onSeeked={({ currentTarget }) => {
          const picture = drawFrame(currentTarget);
          if (picture !== undefined) {
            onFrame(picture);
          }
        }}
        preload="auto"
        src={url}
      />
    )
  );
};

const frameStyles = css({
  blockSize: 0,
  inlineSize: 0,
  position: "absolute",
  visibility: "hidden",
});

const thumbStyles = css({
  "&[data-size=large]": { blockSize: 64 },
  "&[data-size=row]": { blockSize: 6, flexShrink: 0, inlineSize: 6 },
  "&[data-size=tile]": { blockSize: 24 },
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr)",
  gridTemplateRows: "minmax(0, 1fr)",
  minInlineSize: 0,
  placeItems: "center",
});

const pictureStyles = css({
  "&[data-size=row]": {
    blockSize: "100%",
    borderRadius: "sm",
    inlineSize: "100%",
    objectFit: "cover",
  },
  borderRadius: "md",
  boxShadow: "sm",
  display: "block",
  gridArea: "1 / 1",
  maxBlockSize: "100%",
  maxInlineSize: "100%",
  minBlockSize: 0,
});

const playStyles = css({
  backgroundColor: "rgb(0 0 0 / 60%)",
  borderRadius: "full",
  color: "white",
  display: "grid",
  gridArea: "1 / 1",
  padding: 2,
});

// A sheet of paper, white in either theme.
const pageStyles = css({
  aspectRatio: "0.78",
  backgroundColor: "white",
  blockSize: "100%",
  borderRadius: "sm",
  boxShadow: "sm",
  color: "neutral.800",
  containerType: "size",
  overflow: "hidden",
});

const pageTextStyles = css({
  "&[data-code]": { fontFamily: "mono", whiteSpace: "pre" },
  display: "block",
  fontSize: "7cqi",
  lineHeight: "normal",
  overflowWrap: "anywhere",
  padding: "8cqi",
  whiteSpace: "pre-wrap",
});
