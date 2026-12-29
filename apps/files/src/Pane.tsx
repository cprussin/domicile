import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { byteSize } from "@domicile-desktop/sdk-component-library/byte-size";
import { DetailList } from "@domicile-desktop/sdk-component-library/DetailList";
import { EmptyState } from "@domicile-desktop/sdk-component-library/EmptyState";
import { FileIcon } from "@phosphor-icons/react/dist/ssr/File";
import { FolderIcon } from "@phosphor-icons/react/dist/ssr/Folder";
import type { ReactNode } from "react";
import { useState } from "react";

import { css } from "../styled-system/css";
import { flex, grid } from "../styled-system/patterns";
import type { Entry } from "./entry";
import { EntryKind, kindOf } from "./entry";
import type { Fact } from "./facts";
import type { FileAct } from "./file-act";
import type { FilesService } from "./files-service";
import type { Previews } from "./InsideView";
import { InsideView } from "./InsideView";
import { OpenWith } from "./OpenWith";
import type { Crumb } from "./place";
import { crumbsOf, parentOf } from "./place";
import { Thumb, ThumbSize } from "./Thumb";
import { when } from "./when";
import { countOf } from "./words";

/** How many of many picks are drawn. */
const STACKED = 3;

/** The folder shown, when no file is picked. */
export type Around = { count: number; name: string };

type Props = {
  /** `undefined` where the window shows no folder. */
  around: Around | undefined;
  roots: readonly Crumb[];
  now: number;
  onOpen: FileAct["onOpen"];
  /** Moves the picks from the trash to where they were. */
  onPutBack: () => void;
  onTrash: () => void;
  picked: readonly Entry[];
  previews: Previews;
  service: Pick<FilesService, "openers">;
};

/** What the pick is, beside the files. */
export const Pane = ({ around, picked, ...one }: Props) => {
  const [entry, ...others] = picked;
  return (
    <aside aria-label="Preview" className={paneStyles}>
      {entry === undefined && <None around={around} />}
      {entry !== undefined && others.length === 0 && (
        <One {...one} entry={entry} key={entry.path} />
      )}
      {entry !== undefined && others.length > 0 && (
        <Many {...one} picked={picked} />
      )}
    </aside>
  );
};

const None = ({ around }: Pick<Props, "around">) =>
  around === undefined ? (
    <EmptyState
      hint="What's in it shows here."
      icon={FileIcon}
      title="Pick a file"
    />
  ) : (
    <>
      <span aria-hidden className={folderStyles}>
        <FolderIcon size={128} weight="fill" />
      </span>
      <Titled title={around.name}>{countOf(around.count)}</Titled>
    </>
  );

const One = ({
  entry,
  roots,
  now,
  onOpen,
  onPutBack,
  previews,
  service,
}: Omit<Props, "around" | "picked"> & { entry: Entry }) => {
  const [facts, setFacts] = useState<readonly Fact[]>([]);
  // In the trash, where it was.
  const folder = parentOf(entry.was ?? entry.path);
  return (
    <>
      <InsideView entry={entry} onFacts={setFacts} previews={previews} />
      <Titled title={entry.name}>
        {entry.kind === EntryKind.File
          ? `${kindOf(entry)}, ${byteSize(entry.size)}`
          : kindOf(entry)}
      </Titled>
      <span>
        {entry.was === undefined ? (
          <OpenWith entry={entry} onOpen={onOpen} service={service} />
        ) : (
          <PutBack onPutBack={onPutBack} />
        )}
      </span>
      <DetailList
        rows={[
          ...(entry.changed === undefined
            ? []
            : [
                [
                  entry.was === undefined ? "Changed" : "Deleted",
                  when(entry.changed, now),
                ] as const,
              ]),
          ...facts,
          ...(folder === undefined
            ? []
            : [
                [
                  entry.was === undefined ? "Where" : "Was in",
                  crumbsOf(folder, roots)
                    .map(({ name }) => name)
                    .join(" › "),
                ] as const,
              ]),
        ]}
      />
    </>
  );
};

const PutBack = ({ onPutBack }: Pick<Props, "onPutBack">) => (
  <Button onClick={onPutBack} size="sm">
    Put back
  </Button>
);

const Many = ({
  onPutBack,
  onTrash,
  picked,
  previews,
}: Pick<Props, "onPutBack" | "onTrash" | "picked" | "previews">) => (
  <>
    <span className={stackStyles}>
      {stackOf(picked).map((entry) => (
        <span key={entry.path}>
          <Thumb
            entry={entry}
            size={ThumbSize.Tile}
            thumbnails={previews.thumbnails}
          />
        </span>
      ))}
    </span>
    <Titled title={countOf(picked.length)}>
      {picked.some(({ kind }) => kind === EntryKind.File) &&
        byteSize(picked.reduce((total, { size }) => total + size, 0))}
    </Titled>
    <span>
      {picked.every(({ was }) => was === undefined) ? (
        <Button onClick={onTrash} size="sm" variant="dangerGhost">
          Move to trash
        </Button>
      ) : (
        <PutBack onPutBack={onPutBack} />
      )}
    </span>
  </>
);

/** The picks drawn: files, which look like something, before folders. */
const stackOf = (picked: readonly Entry[]): readonly Entry[] =>
  [
    ...picked.filter(({ kind }) => kind !== EntryKind.Folder),
    ...picked.filter(({ kind }) => kind === EntryKind.Folder),
  ].slice(0, STACKED);

const Titled = ({
  children,
  title,
}: {
  children: ReactNode;
  title: string;
}) => (
  <span className={titledStyles}>
    <strong className={titleStyles}>{title}</strong>
    <span className={detailStyles}>{children}</span>
  </span>
);

const paneStyles = flex({
  blockSize: "100%",
  borderInlineStart: "1px solid {colors.divider}",
  boxSizing: "border-box",
  direction: "column",
  fontSize: "ui",
  gap: 4,
  minInlineSize: 0,
  overflowY: "auto",
  padding: 4,
});

const folderStyles = css({
  color: "accent",
  display: "grid",
  flexShrink: 0,
  minBlockSize: 44,
  placeItems: "center",
});

const titledStyles = grid({ gap: 1 });

const titleStyles = css({
  fontSize: "md",
  fontWeight: "semibold",
  letterSpacing: "tight",
  lineHeight: "tight",
  overflowWrap: "anywhere",
  userSelect: "text",
});

const detailStyles = css({ color: "muted" });

// Fanned like photos on a table, the first on top.
const stackStyles = css({
  "& > :nth-child(1)": { zIndex: 1 },
  "& > :nth-child(2)": { rotate: "-7deg", translate: "-{spacing.4}" },
  "& > :nth-child(3)": { rotate: "7deg", translate: "{spacing.4}" },
  "& > *": { gridArea: "1 / 1" },
  display: "grid",
  flexShrink: 0,
  isolation: "isolate",
  minBlockSize: 44,
  placeItems: "center",
});
