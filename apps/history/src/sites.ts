import { domain } from "./domain";
import type { Entry } from "./history-page";

/** A site, and how many of the rows are its. */
export type Site = {
  count: number;
  /** An icon of one of its pages, if any has one. */
  favicon: string | undefined;
  site: string;
};

/** The sites with the most rows in `entries`, most first, at most `limit`. */
export const topSites = (entries: readonly Entry[], limit: number): Site[] =>
  [...Map.groupBy(entries, (entry) => domain(entry.url))]
    .map(([site, rows]) => ({
      count: rows.length,
      favicon: rows.find((row) => row.favicon !== undefined)?.favicon,
      site,
    }))
    .toSorted((a, b) => b.count - a.count)
    .slice(0, limit);
