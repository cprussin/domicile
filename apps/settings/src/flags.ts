// Which of Chromium's flags the Flags page lists, and what it says of each.

import type { EngineFlag } from "./host";

/** The lists of flags to pick from. */
export enum FlagList {
  Available,
  Unavailable,
  /** Those set to something other than their default. */
  Changed,
}

/** Whether `flag` belongs in `list`. A changed one is in another too. */
export const isListed = (flag: EngineFlag, list: FlagList): boolean => {
  switch (list) {
    case FlagList.Available:
      return flag.unavailable === undefined;
    case FlagList.Unavailable:
      return flag.unavailable !== undefined;
    case FlagList.Changed:
      return flag.chosen !== 0;
  }
};

/**
 * Whether `search` finds `flag`: every word is in its name, description or id.
 * A search of `#<id>` finds the flags whose id starts so.
 */
export const isFound = (flag: EngineFlag, search: string): boolean => {
  const wanted = search.trim().toLowerCase();
  if (wanted.startsWith("#")) {
    return flag.id.toLowerCase().startsWith(wanted.slice(1));
  } else {
    const text = `${flag.name} ${flag.description} ${flag.id}`.toLowerCase();
    return wanted.split(/\s+/).every((word) => text.includes(word));
  }
};

/** Whether the engine must restart for `flag` to be as it is chosen. */
export const needsRestart = (flag: EngineFlag): boolean =>
  flag.chosen !== flag.running ||
  (flag.chosen !== 0 && flag.text !== flag.running_text);

/**
 * What `flag` can be set to, for people to read. The default also says
 * whether that is on, while the engine runs with it.
 */
export const optionNames = ({ on, options, running }: EngineFlag): string[] =>
  options.map((option, index) =>
    index === 0 && running === 0 && on !== undefined
      ? `${option} (${on ? "on" : "off"})`
      : option,
  );

/** Why a flag can't be changed, as a sentence. */
export const whyUnavailable = ({
  detail,
  reason,
}: NonNullable<EngineFlag["unavailable"]>): string => {
  switch (reason) {
    case "platform":
      return `Only for ${detail}.`;
    case "missing_part":
      return "For a part of Chrome that Domicile doesn't have.";
    case "protection":
      return `Locked to keep you safe: ${detail}.`;
    case "unchecked":
      return "Locked until we check that it's safe to use here.";
    case "command_line":
      return `Already set when the desktop started, by ${detail}.`;
  }
};
