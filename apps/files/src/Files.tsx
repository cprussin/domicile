import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { EmptyState } from "@domicile-desktop/sdk-component-library/EmptyState";
import { Loading } from "@domicile-desktop/sdk-component-library/Loading";
import { ClockIcon } from "@phosphor-icons/react/dist/ssr/Clock";
import { FolderOpenIcon } from "@phosphor-icons/react/dist/ssr/FolderOpen";
import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/ssr/MagnifyingGlass";
import { TrashIcon } from "@phosphor-icons/react/dist/ssr/Trash";

import type { RefObject } from "react";

import { css } from "../styled-system/css";
import type { Caret } from "./EntryName";
import type { Entry, Sort } from "./entry";
import { FileGrid } from "./FileGrid";
import { FileList } from "./FileList";
import type { Search } from "./Found";
import { hasWords } from "./Found";
import type { FileAct } from "./file-act";
import type { Place } from "./place";
import { PlaceKind } from "./place";
import type { Look } from "./store";
import { View } from "./store";
import type { Thumbnails } from "./thumbnails";
import { unreadable } from "./trouble";
import type { Contents } from "./usePlace";
import { ContentsKind } from "./usePlace";

/** The path of a file being given a new name, and how that starts. */
export type Naming = { caret: Caret; path: string };

/** What the grid and the list show. */
export type FilesProps = {
  act: FileAct;
  entries: readonly Entry[];
  /** The path of the one entry Tab goes to. */
  focusable: string | undefined;
  /** The one being given a new name. */
  naming: Naming | undefined;
  /** The paths picked. */
  paths: ReadonlySet<string>;
  /** What scrolls the files. */
  scroller: RefObject<HTMLElement | null>;
  /** The search these were found by, if one. */
  search: Search | undefined;
  thumbnails: Thumbnails;
};

type Props = FilesProps & {
  contents: Contents;
  look: Look;
  now: number;
  onHome: () => void;
  onSearchEnd: () => void;
  onSort: (sort: Sort) => void;
  place: Place;
};

/** What a place holds, or why it shows nothing. */
export const Files = ({
  contents,
  look,
  now,
  onHome,
  onSearchEnd,
  onSort,
  place,
  ...files
}: Props) => {
  switch (contents.kind) {
    case ContentsKind.Loading: {
      return (
        <div className={waitStyles}>
          <Loading>
            {files.search === undefined ? "Opening…" : "Searching…"}
          </Loading>
        </div>
      );
    }
    case ContentsKind.Unreadable: {
      return (
        <EmptyState
          {...unreadable(contents.error)}
          action={
            <Button onClick={onHome} size="sm" variant="outline">
              Go to Home
            </Button>
          }
          tone="warning"
        />
      );
    }
    case ContentsKind.Listed: {
      return (
        <>
          <Shown
            {...files}
            look={look}
            now={now}
            onSearchEnd={onSearchEnd}
            onSort={onSort}
            place={place}
          />
          {contents.held.unnamed > 0 && (
            <EmptyState
              layout="inline"
              title={
                contents.held.unnamed === 1
                  ? "1 more item has a name that can't be shown"
                  : `${contents.held.unnamed} more items have names that can't be shown`
              }
            />
          )}
        </>
      );
    }
  }
};

const Shown = ({
  look,
  now,
  onSearchEnd,
  onSort,
  place,
  ...files
}: Omit<Props, "contents" | "onHome">) => {
  if (files.entries.length === 0) {
    return files.search === undefined ? (
      <Empty place={place} />
    ) : (
      <EmptyState
        action={
          <Button onClick={onSearchEnd} rounded size="sm" variant="outline">
            Clear search
          </Button>
        }
        hint="Search looks at names, and at the words in text files, Office documents and PDFs."
        icon={MagnifyingGlassIcon}
        title="Nothing found"
      />
    );
  } else {
    switch (viewOf(look, files.search)) {
      case View.Grid: {
        return <FileGrid {...files} />;
      }
      case View.List: {
        return (
          <FileList {...files} now={now} onSort={onSort} sort={look.sort} />
        );
      }
    }
  }
};

/** Words found show in a list, which has room for the lines they are in. */
export const viewOf = ({ view }: Look, search: Search | undefined): View =>
  hasWords(search) ? View.List : view;

const Empty = ({ place }: { place: Place }) => {
  switch (place.kind) {
    case PlaceKind.Folder: {
      return <EmptyState icon={FolderOpenIcon} title="This folder is empty" />;
    }
    case PlaceKind.Recent: {
      return (
        <EmptyState
          hint="Files you change in the next 30 days show here."
          icon={ClockIcon}
          title="Nothing recent"
        />
      );
    }
    case PlaceKind.Trash: {
      return <EmptyState icon={TrashIcon} title="The trash is empty" />;
    }
  }
};

// Shown only once a wait is long enough to notice.
const waitStyles = css({
  animation: "appear {durations.fast} {easings.out} {durations.slow} backwards",
});
