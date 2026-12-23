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
import { crumbsOf, parentOf } from "./place";
import { Thumb, ThumbSize } from "./Thumb";
import { when } from "./when";

/** How many of many picks are drawn. */
const STACKED = 3;

/** The folder shown, when no file is picked. */
export type Around = { count: number; name: string };

type Props = {
  /** `undefined` where the window shows no folder. */
  around: Around | undefined;
  home: string;
  now: number;
  onOpen: FileAct["onOpen"];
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
        <Many picked={picked} previews={one.previews} />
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
      <Titled title={around.name}>{itemsOf(around.count)}</Titled>
    </>
  );

const One = ({
  entry,
  home,
  now,
  onOpen,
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
      {entry.was === undefined && (
        <span>
          <OpenWith entry={entry} onOpen={onOpen} service={service} />
        </span>
      )}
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
                  crumbsOf(folder, home)
                    .map(({ name }) => name)
                    .join(" › "),
                ] as const,
              ]),
        ]}
      />
    </>
  );
};

const Many = ({ picked, previews }: Pick<Props, "picked" | "previews">) => (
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
    <Titled title={itemsOf(picked.length)}>
      {picked.some(({ kind }) => kind === EntryKind.File) &&
        byteSize(picked.reduce((total, { size }) => total + size, 0))}
    </Titled>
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

const itemsOf = (count: number): string =>
  count === 1 ? "1 item" : `${count} items`;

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
