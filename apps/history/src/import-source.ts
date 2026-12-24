// The other browsers' profiles the app can copy history from, and how it
// words them.

/** Another browser's profile on this computer. */
export type ImportSource = {
  /** The account signed in to the profile, if any. */
  account: string | undefined;
  /** The browser's name, such as "Google Chrome". */
  from: string;
  /** What the app host calls it. */
  id: string;
  /** When its history was last copied here, if ever. */
  lastImport: number | undefined;
  /** The profile's own name, such as "Work". */
  profile: string;
};

/** What there is to import from, and to take out again. */
export type ImportSources = {
  /** Whether the history may hold imported visits, whatever they came from. */
  imported: boolean;
  /** The other browsers' profiles on this computer with a history. */
  sources: ImportSource[];
};

/** How far an import has got, in visits. */
export type ImportProgress = { done: number; total: number };

/** The line under a source's name: its browser, account and last import. */
export const sourceDetail = (
  { account, from, lastImport }: ImportSource,
  locale?: string,
): string =>
  [
    from,
    account,
    lastImport === undefined
      ? undefined
      : `Last imported ${new Date(lastImport).toLocaleDateString(locale, {
          day: "numeric",
          month: "short",
        })}`,
  ]
    .filter((part) => part !== undefined)
    .join(" · ");

/** What an import that added `added` visits did. */
export const importedTitle = (added: number, locale?: string): string => {
  switch (added) {
    case 0:
      return "Your history is up to date";
    case 1:
      return "Imported 1 visit";
    default:
      return `Imported ${added.toLocaleString(locale)} visits`;
  }
};
