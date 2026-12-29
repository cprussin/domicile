// The options the shell declares, read from its `options.json`. See
// `docs/WRITING-A-SHELL.md#options`.

import type { Result } from "@cprussin/option-result";
import { Err, Ok } from "@cprussin/option-result";
import type {
  Option,
  OptionPage,
  Options,
} from "@domicile-desktop/sdk/options";
import { optionsSchema } from "@domicile-desktop/sdk/options";
import { z } from "zod";

import type { ConfigPath } from "./config-document";
import { parseDocument } from "./config-document";
import { PageId } from "./pages";

/** An option as search lists it. */
export type ShellOption = {
  /** The names of the groups it is in. */
  group: string;
  page: PageId;
  title: string;
};

/** Options declared together, which one page shows as a card. */
export type OptionGroup = {
  page: PageId;
  /** The keys under `shell_options` down to the group. */
  path: readonly string[];
  options: readonly {
    option: Option;
    /** Where its value is in the config. */
    path: ConfigPath;
  }[];
};

/** The page each name `onPage` takes puts an option on. */
const PAGE_CALLED: Readonly<Record<OptionPage, PageId>> = {
  appearance: PageId.Appearance,
  apps: PageId.Apps,
  assistant: PageId.Assistant,
  displays: PageId.Displays,
  keyboard: PageId.Keyboard,
  pointer: PageId.Pointer,
  power: PageId.Power,
};

/** The declaration in `text`, or why it is not one. */
export const readDeclaration = (text: string): Result<Options, string> =>
  parseDocument(text).andThen((document) => {
    const read = optionsSchema.safeParse(document);
    return read.success ? Ok(read.data) : Err(z.prettifyError(read.error));
  });

/**
 * The groups of `options`, each on the page it or a group it is in names, and
 * on Desktop options where none does.
 */
export const groupsIn = (
  options: Options,
  path: readonly string[] = [],
  page: PageId = PageId.Shell,
): OptionGroup[] => {
  const entries = Object.entries(options).map(([key, entry]) => ({
    entry,
    key,
    on: entry.page === undefined ? page : PAGE_CALLED[entry.page],
  }));
  const own = Map.groupBy(
    entries.flatMap(({ entry, key, on }) =>
      entry.kind === "group"
        ? []
        : [{ on, option: entry, path: ["shell_options", ...path, key] }],
    ),
    ({ on }) => on,
  );
  return [
    ...[...own].map(([on, placed]) => ({
      options: placed.map(({ option, path: at }) => ({ option, path: at })),
      page: on,
      path,
    })),
    ...entries.flatMap(({ entry, key, on }) =>
      entry.kind === "group" ? groupsIn(entry.options, [...path, key], on) : [],
    ),
  ];
};

/** The groups `page` shows. */
export const groupsOn = (
  groups: readonly OptionGroup[],
  page: PageId,
): OptionGroup[] => groups.filter((group) => group.page === page);

/** Each option in `groups`, for search. */
export const optionsIn = (groups: readonly OptionGroup[]): ShellOption[] =>
  groups.flatMap(({ options, page, path }) =>
    options.map(({ option }) => ({
      group: groupTitle(path),
      page,
      title: option.label,
    })),
  );

/** A group's keys as a title: `nightLight` is "Night light". */
export const groupTitle = (path: readonly string[]): string =>
  path.map(inWords).join(" › ");

const inWords = (key: string): string => {
  const words = key.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
};
