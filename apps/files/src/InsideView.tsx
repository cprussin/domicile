import { EmptyState } from "@domicile-desktop/sdk-component-library/EmptyState";
import type { SyntheticEvent } from "react";
import { useState } from "react";

import { css, cx } from "../styled-system/css";
import type { Entry } from "./entry";
import type { Fact } from "./facts";
import { dimensionsOf, lengthOf } from "./facts";
import type { Inside, PreviewFiles } from "./inside";
import { InsideKind } from "./inside";
import { Thumb, ThumbSize } from "./Thumb";
import type { Thumbnails } from "./thumbnails";
import { ReadKind, useInside } from "./useInside";
import { useObjectUrl } from "./useObjectUrl";

export type Previews = { files: PreviewFiles; thumbnails: Thumbnails };

type Props = {
  entry: Entry;
  /** Whether it has a window's room rather than a pane's. */
  large?: boolean;
  /** What showing it tells about it. */
  onFacts?: (facts: readonly Fact[]) => void;
  previews: Previews;
};

/** What is inside `entry`: its picture until the rest is read. */
export const InsideView = ({
  entry,
  large = false,
  onFacts,
  previews: { files, thumbnails },
}: Props) => {
  const read = useInside(files, entry);
  /** Such as a picture of a kind the browser doesn't know, until it changes. */
  const [broken, setBroken] = useState<Inside | undefined>(undefined);
  const small = (
    <Thumb entry={entry} size={ThumbSize.Large} thumbnails={thumbnails} />
  );
  return (
    <div className={viewStyles} data-large={large ? "" : undefined}>
      {read.kind === ReadKind.Read && read.inside !== broken ? (
        <Shown
          inside={read.inside}
          name={entry.name}
          onBroken={() => {
            setBroken(read.inside);
          }}
          onFacts={onFacts}
          small={small}
        />
      ) : (
        small
      )}
      {read.kind === ReadKind.Unreadable && (
        <EmptyState layout="inline" title="Its contents can't be read" />
      )}
    </div>
  );
};

type ShownProps = {
  name: string;
  onBroken: () => void;
  onFacts: Props["onFacts"];
};

const Shown = ({
  inside,
  small,
  ...shown
}: ShownProps & { inside: Inside; small: React.ReactNode }) => {
  switch (inside.kind) {
    case InsideKind.Picture: {
      return <Picture {...shown} file={inside.file} />;
    }
    case InsideKind.Video: {
      return <Video {...shown} file={inside.file} />;
    }
    case InsideKind.Sound: {
      return (
        <div className={soundStyles}>
          {small}
          <Sound {...shown} file={inside.file} />
        </div>
      );
    }
    case InsideKind.Pdf: {
      return <Pdf file={inside.file} name={shown.name} />;
    }
    case InsideKind.Text: {
      return (
        <div className={textStyles} data-selectable="">
          {inside.text}
          {inside.cut && "…"}
        </div>
      );
    }
    case InsideKind.Nothing: {
      return small;
    }
    case InsideKind.TooBig: {
      return (
        <>
          {small}
          <EmptyState layout="inline" title="Too large to show here" />
        </>
      );
    }
  }
};

const Picture = ({
  file,
  name,
  onBroken,
  onFacts,
}: ShownProps & { file: Blob }) => {
  const url = useObjectUrl(file);
  return (
    url !== undefined && (
      // biome-ignore lint/a11y/noNoninteractiveElementInteractions: loading is no interaction
      <img
        alt={name}
        className={pictureStyles}
        draggable={false}
        onError={onBroken}
        onLoad={({ currentTarget: { naturalHeight, naturalWidth } }) => {
          onFacts?.(dimensionsOf(naturalWidth, naturalHeight));
        }}
        src={url}
      />
    )
  );
};

const Video = ({
  file,
  name,
  onBroken,
  onFacts,
}: ShownProps & { file: Blob }) => {
  const url = useObjectUrl(file);
  return (
    url !== undefined && (
      // biome-ignore lint/a11y/useMediaCaption: the user's own video, with the captions it has
      <video
        aria-label={name}
        className={pictureStyles}
        controls
        onError={onBroken}
        onLoadedMetadata={({
          currentTarget: { duration, videoHeight, videoWidth },
        }) => {
          onFacts?.([
            ...dimensionsOf(videoWidth, videoHeight),
            ...lengthOf(duration),
          ]);
        }}
        src={url}
      />
    )
  );
};

const Sound = ({
  file,
  name,
  onBroken,
  onFacts,
}: ShownProps & { file: Blob }) => {
  const url = useObjectUrl(file);
  return (
    url !== undefined && (
      // biome-ignore lint/a11y/useMediaCaption: the user's own sound
      <audio
        aria-label={name}
        className={playerStyles}
        controls
        onError={onBroken}
        onLoadedMetadata={({
          currentTarget: { duration },
        }: SyntheticEvent<HTMLAudioElement>) => {
          onFacts?.(lengthOf(duration));
        }}
        src={url}
      />
    )
  );
};

const Pdf = ({ file, name }: { file: Blob; name: string }) => {
  const url = useObjectUrl(file);
  return (
    url !== undefined && (
      <iframe
        className={cx(pictureStyles, pdfStyles)}
        // The viewer without its toolbar.
        src={`${url}#toolbar=0&navpanes=0&view=FitH`}
        title={name}
      />
    )
  );
};

const viewStyles = css({
  "--room": "{spacing.72}",
  "&[data-large]": { "--room": "{spacing.160}" },
  display: "grid",
  flexShrink: 0,
  gridTemplateColumns: "minmax(0, 1fr)",
  justifyItems: "center",
  minBlockSize: 44,
  minInlineSize: 0,
  placeContent: "center",
});

const pictureStyles = css({
  borderRadius: "lg",
  display: "block",
  maxBlockSize: "min(var(--room), 65vh)",
  maxInlineSize: "100%",
  objectFit: "contain",
});

const pdfStyles = css({
  backgroundColor: "white",
  blockSize: "var(--room)",
  borderStyle: "none",
  inlineSize: "100%",
});

const soundStyles = css({
  display: "grid",
  gap: 4,
  gridTemplateColumns: "minmax(0, 1fr)",
  inlineSize: "100%",
  justifyItems: "center",
});

const playerStyles = css({
  blockSize: 10,
  inlineSize: "100%",
  maxInlineSize: 120,
});

// A sheet of paper, white in either theme.
const textStyles = css({
  backgroundColor: "white",
  borderRadius: "md",
  boxShadow: "sm",
  boxSizing: "border-box",
  color: "neutral.800",
  fontFamily: "mono",
  fontSize: "xs",
  inlineSize: "100%",
  maxBlockSize: "min(var(--room), 65vh)",
  overflow: "auto",
  overflowWrap: "anywhere",
  padding: 4,
  userSelect: "text",
  whiteSpace: "pre-wrap",
});
