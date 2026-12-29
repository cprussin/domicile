// What a place holds, as the app lists it.

import { kindLabel } from "@domicile-desktop/sdk-component-library/file-kind";
import { stemEnd } from "@domicile-desktop/sdk-component-library/file-stem";

import type { Hit, Item, TrashedItem } from "./files-service";
import { nameOf } from "./place";

/** What an entry is, or for a link what it leads to. */
export enum EntryKind {
  File,
  Folder,
  BrokenLink,
  /** Such as a socket. */
  Special,
}

const KINDS: Record<Item["kind"], EntryKind> = {
  broken_link: EntryKind.BrokenLink,
  file: EntryKind.File,
  folder: EntryKind.Folder,
  special: EntryKind.Special,
};

export type Entry = {
  path: string;
  name: string;
  kind: EntryKind;
  /** In bytes; 0 for a folder. */
  size: number;
  /**
   * When it last changed, or in the trash when it was put there, in
   * milliseconds since 1970, if known.
   */
  changed: number | undefined;
  /** The line of its text a search found it by, if not by its name. */
  line: string | undefined;
  /** Where something in the trash was, if the trash says. */
  was: string | undefined;
};

export const entryOf = (path: string, item: Item): Entry => ({
  changed: item.modified_ms,
  kind: KINDS[item.kind],
  line: undefined,
  name: item.name,
  path,
  size: item.size,
  was: undefined,
});

export const foundEntryOf = ({ item, line, path }: Hit): Entry => ({
  ...entryOf(path, item),
  line,
});

export const trashedEntryOf = ({
  deleted,
  item,
  path,
  was,
}: TrashedItem): Entry => ({
  ...entryOf(path, item),
  changed: deleted === undefined ? undefined : new Date(deleted).getTime(),
  name: was === undefined ? item.name : nameOf(was),
  was,
});

/** What an entry is, in the user's words, such as "JPG image". */
export const kindOf = ({ kind, name }: Entry): string => {
  switch (kind) {
    case EntryKind.File: {
      return kindLabel(name);
    }
    case EntryKind.Folder: {
      return "Folder";
    }
    case EntryKind.BrokenLink: {
      return "Broken link";
    }
    case EntryKind.Special: {
      return "System file";
    }
  }
};

export enum Sort {
  Name,
  Newest,
  Largest,
  Kind,
}

const NAMES = new Intl.Collator(undefined, { numeric: true });

/** `entries` in the order of `sort`, folders first. */
export const sorted = (
  entries: readonly Entry[],
  sort: Sort,
): readonly Entry[] => {
  const compare = COMPARE[sort];
  return entries.toSorted(
    (one, other) =>
      Number(other.kind === EntryKind.Folder) -
        Number(one.kind === EntryKind.Folder) ||
      compare(one, other) ||
      NAMES.compare(one.name, other.name),
  );
};

/** What each sort goes by before the name. */
const COMPARE: Record<Sort, (one: Entry, other: Entry) => number> = {
  [Sort.Name]: () => 0,
  [Sort.Newest]: (one, other) => (other.changed ?? 0) - (one.changed ?? 0),
  [Sort.Largest]: (one, other) => other.size - one.size,
  [Sort.Kind]: (one, other) => NAMES.compare(kindOf(one), kindOf(other)),
};

/** `entries` without those with hidden names, unless `hidden` shows them. */
export const visible = (
  entries: readonly Entry[],
  hidden: boolean,
): readonly Entry[] =>
  hidden ? entries : entries.filter(({ name }) => !name.startsWith("."));

/** What a zip of `entries` is called. */
export const zipNameOf = (entries: readonly Entry[]): string => {
  const [entry] = entries;
  if (entries.length !== 1 || entry === undefined) {
    return "Archive.zip";
  } else {
    const { kind, name } = entry;
    return `${kind === EntryKind.File ? name.slice(0, stemEnd(name)) : name}.zip`;
  }
};
