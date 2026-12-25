// What a launcher finds for typed words: applications, open windows, and the
// web.

import {
  TypedAddressKind,
  typedAddress,
} from "@domicile-desktop/manganese-address/typed-address";
import type { InstalledApp } from "@domicile-desktop/sdk/system";
import { findApps } from "@domicile-desktop/system-apps/find-apps";
import { useEffect, useRef, useState } from "react";

import { useDesk, useKeyboardWhile } from "./desk";
import { useInstalledApps } from "./installed-apps";
import { useLaunch } from "./launch";
import type { OpenWindow } from "./open-window";

export enum FoundKind {
  App,
  Window,
  Web,
}

type Listed = Pick<OpenWindow, "id" | "isPrivate" | "title">;

const Found = {
  App: (app: InstalledApp) => ({
    app,
    key: app.id,
    kind: FoundKind.App as const,
    label: app.name,
  }),
  Web: (typed: string, label: string) => ({
    key: "web",
    kind: FoundKind.Web as const,
    label,
    typed,
  }),
  Window: ({ id, isPrivate, title }: Listed) => ({
    id,
    isPrivate,
    key: id,
    kind: FoundKind.Window as const,
    label: title,
  }),
};

export type Found = ReturnType<(typeof Found)[keyof typeof Found]>;

/** Of each kind, unless nothing is typed. */
const MOST = 6;

export const found = (
  query: string,
  apps: readonly InstalledApp[],
  windows: readonly Listed[],
): readonly Found[] => {
  const address = typedAddress(query);
  if (address === undefined) {
    return apps.map(Found.App);
  } else {
    const words = query.trim();
    const here = [
      ...findApps(apps, words, MOST).map(Found.App),
      ...windows
        .filter(({ title }) =>
          title.toLowerCase().includes(words.toLowerCase()),
        )
        .slice(0, MOST)
        .map(Found.Window),
    ];
    return address.kind === TypedAddressKind.Site
      ? [Found.Web(words, `Go to ${words}`), ...here]
      : [...here, Found.Web(words, `Search the web for ${words}`)];
  }
};

/** Whether `result` names a private window; see `privateMark`. */
export const isPrivateResult = (result: Found): boolean =>
  result.kind === FoundKind.Window && result.isPrivate;

export type Finder = {
  query: string;
  setQuery: (query: string) => void;
  results: readonly Found[];
  /** Which of `results` Enter opens. */
  picked: number;
  /** Go `by` results down, around the ends. */
  step: (by: number) => void;
  open: (result: Found) => void;
};

/** The launcher while it is up; `onDone` hears the user open something. */
export const useFinder = (onDone: () => void): Finder => {
  const { activate, windows } = useDesk();
  const launch = useLaunch();
  const apps = useInstalledApps(true);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState(0);
  const results = found(query, apps, windows);
  return {
    open: (result) => {
      onDone();
      switch (result.kind) {
        case FoundKind.App: {
          launch.app(result.app);
          break;
        }
        case FoundKind.Window: {
          activate(result.id);
          break;
        }
        case FoundKind.Web: {
          launch.web(result.typed);
          break;
        }
      }
    },
    picked,
    query,
    results,
    setQuery: (next) => {
      setQuery(next);
      setPicked(0);
    },
    step: (by) => {
      if (results.length > 0) {
        setPicked((was) => (was + by + results.length) % results.length);
      }
    },
  };
};

/**
 * Refs for a launcher's field, which takes the keyboard as it opens, and its
 * list, whose `picked` line stays in view.
 */
export const useFinderElements = (picked: number) => {
  useKeyboardWhile(true);
  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    field.current?.focus();
  }, []);
  useEffect(() => {
    list.current?.children[picked]?.scrollIntoView({ block: "nearest" });
  }, [picked]);
  return { field, list };
};
