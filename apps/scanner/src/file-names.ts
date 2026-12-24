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
    name: `${part.name}.${extension}`,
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
 * The parts named as files can be, no two alike. Those that would have one
 * name are numbered, and so is a name that asks for it.
 */
const numbered = (
  parts: readonly Part[],
  naming: Naming,
): { name: string; pages: readonly Page[] }[] => {
  const { digits, firstNumber } = naming.save;
  const made = parts.map((one) => {
    const asks = one.name === undefined && naming.save.name.includes(NUMBER);
    const name = `${one.name?.trim() ?? filledIn(one, naming)}${one.after}`;
    return { asks, name: asks ? name : safe(name), pages: one.pages };
  });
  const counts = new Map<string, number>();
  for (const { name } of made) {
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const isAlone = ({ asks, name }: { asks: boolean; name: string }) =>
    !asks && counts.get(name) === 1;
  // A name without a number keeps it, so the numbers go round those.
  const taken = new Set(made.filter(isAlone).map(({ name }) => name));
  const next = new Map<string, number>();
  return made.map((one) => {
    if (isAlone(one)) {
      return { name: one.name, pages: one.pages };
    } else {
      let number = next.get(one.name) ?? firstNumber;
      let name = withNumber(one, String(number).padStart(digits, "0"));
      while (taken.has(name)) {
        number += 1;
        name = withNumber(one, String(number).padStart(digits, "0"));
      }
      taken.add(name);
      next.set(one.name, number + 1);
      return { name, pages: one.pages };
    }
  });
};

/** Where a name's number goes. */
const NUMBER = "{number}";

/** `name` with `number` where it asks for it, or else after it. */
const withNumber = (
  { asks, name }: { asks: boolean; name: string },
  number: string,
): string => {
  const whole = plain(name.replaceAll(NUMBER, number));
  if (asks && bytesIn(whole) <= LONGEST) {
    return whole;
  } else {
    const rest = asks ? name.replaceAll(NUMBER, "") : name;
    return `${safe(rest, LONGEST - number.length - 1)} ${number}`;
  }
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

/** `name` as a file can have it, at most `longest` bytes. */
const safe = (name: string, longest = LONGEST): string => {
  let kept = plain(name);
  while (bytesIn(kept) > longest) {
    kept = [...kept].slice(0, -1).join("").trimEnd();
  }
  return kept === "" ? "Scan" : kept;
};

/** `name` without what a file's name can't have. */
const plain = (name: string): string =>
  name
    .replaceAll(/[/\p{Cc}]/gu, "-")
    .replace(/^\.+/u, "")
    .trim();

const bytesIn = (text: string): number => new TextEncoder().encode(text).length;
