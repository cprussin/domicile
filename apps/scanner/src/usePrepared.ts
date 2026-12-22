// Each page made ready to save as soon as it is in, so the user sees how
// large its file will be and saving takes no wait.

import { useEffect, useMemo, useRef, useState } from "react";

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
  const asked = useRef(new Set<string>());
  // These settings change the file, not its pages.
  const how = JSON.stringify(
    makingFor({ ...save, author: "", password: "", title: "" }),
  );

  useEffect(() => {
    let current = true;
    const making = JSON.parse(how) as Making;
    const makeReady = async () => {
      for (const page of pages) {
        const key = keyOf(page, how);
        if (current && !asked.current.has(key)) {
          asked.current.add(key);
          const made = await maker.prepare(pageToSave(page), making);
          setPrepared((all) => new Map(all).set(key, made));
        }
      }
    };
    const timer = setTimeout(async () => {
      try {
        await makeReady();
      } catch (error) {
        if (current) {
          onFailure(error);
        }
      }
    }, SETTLE_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [how, maker, onFailure, pages]);

  return useMemo(() => {
    const of = (page: Page) => prepared.get(keyOf(page, how));
    return { of, ready: pages.every((page) => of(page) !== undefined) };
  }, [how, pages, prepared]);
};

const keyOf = ({ path, turned }: Page, how: string): string =>
  JSON.stringify([path, turned, how]);
