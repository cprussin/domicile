// `domicile-app-host`, the process the app runs, as History uses it: the
// browser's history, its browsing data and its windows. Every reply is parsed.
// The protocol is `domicile_app_host`'s, which the client is
// generated from.

import type { StartHost } from "@domicile-desktop/app-host-client";
import { spawnedAppHost } from "@domicile-desktop/app-host-client";

import type { HistoryItem, PageQuery } from "./history-page";
import type { ImportProgress, ImportSources } from "./import-source";

/** What `clear_browsing_data` removes. */
export type ClearRequest = {
  /** Only data changed since this time. */
  since: number;
  /** `DataTypeSet` names; see `clear-data.ts`. */
  types: readonly string[];
  /** Only these origins' data; every origin's when absent. */
  origins?: readonly string[];
};

/** What the app asks of the browser. */
export type HistoryHost = {
  /**
   * Pages with a visit before `endTime` whose title or URL matches `text`,
   * ordered by their latest such visit, newest first.
   */
  history: (query: PageQuery) => Promise<HistoryItem[]>;
  /** The times of every visit to `url`. */
  visits: (url: string) => Promise<number[]>;
  /** Removes the visits at these times. */
  deleteHistory: (visits: readonly number[]) => Promise<void>;
  clearBrowsingData: (request: ClearRequest) => Promise<void>;
  importSources: () => Promise<ImportSources>;
  /**
   * Copies a source's history into the browser's, telling `onProgress` how
   * far it has got. Resolves with how many visits it added.
   */
  importHistory: (
    source: string,
    onProgress: (progress: ImportProgress) => void,
  ) => Promise<number>;
  /** Removes every visit an import added. */
  removeImportedHistory: () => Promise<void>;
  /** Opens `url` in a browser window. */
  openUrl: (url: string) => Promise<void>;
};

/**
 * The host as a process the app spawns, speaking framed JSON on its stdin and
 * stdout. It starts on the first request, and again after it ends.
 */
export const spawnedHost = (spawn: StartHost): HistoryHost => {
  const importing = new Set<(progress: ImportProgress) => void>();
  const { ask } = spawnedAppHost({
    onEvent: (event) => {
      switch (event.type) {
        case "changed":
          // A config file changed, and History shows none.
          break;
        case "import_progress":
          for (const onProgress of importing) {
            onProgress({ done: event.done, total: event.total });
          }
          break;
      }
    },
    spawn,
  });

  return {
    clearBrowsingData: async (request) => {
      await ask({ ...request, type: "clear_browsing_data" }, "cleared");
    },
    deleteHistory: async (visits) => {
      await ask({ type: "delete_history", visits }, "deleted");
    },
    history: async ({ endTime, maxResults, text }) => {
      const reply = await ask(
        {
          end_time: endTime,
          max_results: maxResults,
          text,
          type: "history",
        },
        "history",
      );
      return reply.items;
    },
    importHistory: async (source, onProgress) => {
      importing.add(onProgress);
      try {
        const reply = await ask(
          { source, type: "import_history" },
          "imported_history",
        );
        return reply.added;
      } finally {
        importing.delete(onProgress);
      }
    },
    importSources: async () => {
      const reply = await ask({ type: "import_sources" }, "import_sources");
      return {
        imported: reply.imported,
        sources: reply.sources.map(
          ({ last_import: lastImport, ...source }) => ({
            ...source,
            lastImport,
          }),
        ),
      };
    },
    openUrl: async (url) => {
      await ask({ type: "open_url", url }, "opened");
    },
    removeImportedHistory: async () => {
      await ask({ type: "remove_imported_history" }, "deleted");
    },
    visits: async (url) => {
      const reply = await ask({ type: "visits", url }, "visits");
      return reply.times;
    },
  };
};
