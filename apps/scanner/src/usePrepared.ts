// Each page made ready to save as soon as it is in, so the user sees how
// large its file will be and saving takes no wait.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { Page } from "./documents";
import { makingFor, pageToSave } from "./making";
import type { PageMaker, Prepared } from "./scanner-service";
import type { Making } from "./scanner-wire-types";
import type { SaveSettings } from "./settings";

/** How long settings must hold still before pages are made ready anew. */
const SETTLE_MS = 300;

type Options = {
  pages: readonly Page[];
  save: SaveSettings;
  maker: Pick<PageMaker, "prepare">;
  /** Hears why a page can't be made ready. */
  onFailure: (error: unknown) => void;
};

export type PreparedPages = {
  /** The page made ready, or `undefined` until it is. */
  of: (page: Page) => Prepared | undefined;
  /** Whether every page is ready. */
  ready: boolean;
  /** Tries the pages that failed again, quietly if they still can't be. */
  retry: () => void;
};

export const usePrepared = ({
  maker,
  onFailure,
  pages,
  save,
}: Options): PreparedPages => {
  const [prepared, setPrepared] = useState<ReadonlyMap<string, Prepared>>(
    new Map(),
  );
  /** What is made or being made, by key. One that fails is taken out. */
  const asked = useRef(new Map<string, Promise<void>>());
  /** The pages whose failure the user was told of, by key. */
  const told = useRef(new Set<string>());
  const running = useRef<AbortController>(undefined);
  // These settings change the file, not its pages.
  const how = JSON.stringify(
    makingFor({ ...save, author: "", password: "", title: "" }),
  );

  /** Makes the pages that are not ready so, in place of the run before. */
  const start = useCallback(
    (again: boolean) => {
      running.current?.abort();
      const run = new AbortController();
      running.current = run;
      const making = JSON.parse(how) as Making;
      const makeOne = async (page: Page, key: string) => {
        const made = await maker.prepare(pageToSave(page), making);
        setPrepared((all) => new Map(all).set(key, made));
      };
      const makeReady = async () => {
        const failed = new Map<string, unknown>();
        for (const page of pages) {
          if (run.signal.aborted) {
            break;
          }
          const key = keyOf(page, how);
          const under = asked.current.get(key) ?? makeOne(page, key);
          asked.current.set(key, under);
          try {
            await under;
          } catch (error) {
            asked.current.delete(key);
            failed.set(key, error);
          }
        }
        // One is enough to say, as most fail for one reason.
        const [error] = failed.values();
        if (failed.size > 0 && !run.signal.aborted) {
          if (
            again &&
            [...failed.keys()].every((key) => told.current.has(key))
          ) {
            // biome-ignore lint/suspicious/noConsole: the user was told, and has put it away
            console.error("still can't get the pages ready to save", error);
          } else {
            told.current = new Set(failed.keys());
            onFailure(error);
          }
        }
      };
      const timer = setTimeout(makeReady, SETTLE_MS);
      run.signal.addEventListener("abort", () => {
        clearTimeout(timer);
      });
    },
    [how, maker, onFailure, pages],
  );

  useEffect(() => {
    start(false);
    return () => {
      running.current?.abort();
    };
  }, [start]);

  return useMemo(() => {
    const of = (page: Page) => prepared.get(keyOf(page, how));
    return {
      of,
      ready: pages.every((page) => of(page) !== undefined),
      retry: () => {
        start(true);
      },
    };
  }, [how, pages, prepared, start]);
};

const keyOf = ({ path, turned }: Page, how: string): string =>
  JSON.stringify([path, turned, how]);
