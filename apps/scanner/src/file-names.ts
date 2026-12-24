// The files the pages are saved as, and their names.

import type { Document, Documents, Page } from "./documents";
import { pagesOf } from "./documents";
import type { SaveSettings } from "./settings";

export type Format = SaveSettings["format"];

/** What each format is called. */
export const FORMATS: Record<Format, string> = {
  jpeg: "JPEG",
  pdf: "PDF",
  png: "PNG",
  pnm: "PNM",
  postscript: "PostScript",
  text: "Text",
  tiff: "TIFF",
  webp: "WebP",
};

const EXTENSIONS: Record<Format, string> = {
  jpeg: "jpg",
  pdf: "pdf",
  png: "png",
  pnm: "pnm",
  postscript: "ps",
  text: "txt",
  tiff: "tif",
  webp: "webp",
};

/** Whether one file of `format` can hold several pages. */
export const holdsPages = (format: Format): boolean => {
  switch (format) {
    case "pdf":
    case "postscript":
    case "text":
    case "tiff": {
      return true;
    }
    case "jpeg":
    case "png":
    case "pnm":
    case "webp": {
      return false;
    }
  }
};

/** Whether each document is saved as one file, rather than one a page. */
export const isOneFile = ({ format, oneFile }: SaveSettings): boolean =>
  oneFile && holdsPages(format);

export enum WhatKind {
  Everything,
  Document,
  Pages,
}

/** What the user asked to save. */
export const What = {
  Document: (id: string) => ({ id, kind: WhatKind.Document as const }),
  Everything: () => ({ kind: WhatKind.Everything as const }),
  Pages: (ids: ReadonlySet<string>) => ({
    ids,
    kind: WhatKind.Pages as const,
  }),
};

export type What = ReturnType<(typeof What)[keyof typeof What]>;

/** One file to save. */
export type PlannedFile = { name: string; pages: readonly Page[] };

export type Naming = {
  save: SaveSettings;
  now: Date;
  /** The first line of text on a page, once it is read. */
  firstLine: (page: Page) => string | undefined;
};

/** The files `what` is saved as. */
export const plannedFiles = (
  documents: Documents,
  what: What,
  naming: Naming,
): PlannedFile[] => {
  const extension = EXTENSIONS[naming.save.format];
  return numbered(partsOf(documents, what, naming), naming).map((part) => ({
    name: `${safe(part.name)}.${extension}`,
    pages: part.pages,
  }));
};

/** Each document's name by its id: the user's, or the one its file gets. */
export const documentNames = (
  documents: Documents,
  naming: Naming,
): ReadonlyMap<string, string> => {
  const own = numbered(
    documents.map((document) => part(document, document.pages)),
    naming,
  );
  return new Map(
    documents.map((document, index) => [
      document.id,
      document.name ?? own[index]?.name ?? "",
    ]),
  );
};

/** Some pages for one file. `name` is `undefined` for a new file's. */
type Part = {
  name: string | undefined;
  /** Put after the name. */
  after: string;
  pages: readonly Page[];
};

const part = (
  { name }: Pick<Document, "name">,
  pages: readonly Page[],
  after = "",
): Part => ({ after, name, pages });

const partsOf = (
  documents: Documents,
  what: What,
  { save }: Naming,
): Part[] => {
  const whole = isOneFile(save);
  const each = (document: Document): Part[] =>
    whole
      ? [part(document, document.pages)]
      : document.pages.map((page) => part(document, [page]));
  switch (what.kind) {
    case WhatKind.Everything: {
      return documents.flatMap(each);
    }
    case WhatKind.Document: {
      return documents.filter(({ id }) => id === what.id).flatMap(each);
    }
    case WhatKind.Pages: {
      const pages = pagesOf(documents).filter(({ id }) => what.ids.has(id));
      const from = documents.find(({ pages: all }) =>
        all.some(({ id }) => id === pages[0]?.id),
      );
      if (from === undefined) {
        return [];
      } else if (whole) {
        const all = pages.length === pagesOf(documents).length;
        return [part(from, pages, all ? "" : ", part")];
      } else {
        return pages.map((page) => part(from, [page]));
      }
    }
  }
};

/**
 * The parts named. Those that would have one name are numbered, and so is a
 * name that asks for it.
 */
const numbered = (
  parts: readonly Part[],
  naming: Naming,
): { name: string; pages: readonly Page[] }[] => {
  const { digits, firstNumber } = naming.save;
  const made = parts.map((one) => ({
    asks: one.name === undefined && naming.save.name.includes("{number}"),
    name: `${one.name?.trim() ?? filledIn(one, naming)}${one.after}`,
    pages: one.pages,
  }));
  return made.map(({ asks, name, pages }, index) => {
    const same = (other: { name: string }) => other.name === name;
    const number = String(
      firstNumber + made.slice(0, index).filter(same).length,
    ).padStart(digits, "0");
    if (asks) {
      return { name: name.replaceAll("{number}", number), pages };
    } else {
      return {
        name: made.filter(same).length > 1 ? `${name} ${number}` : name,
        pages,
      };
    }
  });
};

/** The name for a new file, but for its number. */
const filledIn = (
  { pages }: Part,
  { firstLine, now, save }: Naming,
): string => {
  const two = (number: number) => String(number).padStart(2, "0");
  const date = [
    now.getFullYear(),
    two(now.getMonth() + 1),
    two(now.getDate()),
  ].join("-");
  const time = `${two(now.getHours())}.${two(now.getMinutes())}`;
  const [first] = pages;
  const line = first === undefined ? undefined : firstLine(first);
  const name = save.name
    .replaceAll("{date}", date)
    .replaceAll("{time}", time)
    .replaceAll("{first line}", line ?? "")
    .replaceAll(/\s+/gu, " ")
    .trim();
  return name === "" ? "Scan" : name;
};

/** The longest name kept, so that it and its ending fit in a file's 255 bytes. */
const LONGEST = 200;

/** `name` as a file can have it. */
const safe = (name: string): string => {
  const plain = name
    .replaceAll(/[/\p{Cc}]/gu, "-")
    .replace(/^\.+/u, "")
    .trim();
  let kept = plain;
  while (new TextEncoder().encode(kept).length > LONGEST) {
    kept = [...kept].slice(0, -1).join("");
  }
  return kept === "" ? "Scan" : kept;
};
