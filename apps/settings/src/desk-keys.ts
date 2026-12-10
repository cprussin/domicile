// The keys and gestures on the desk, as Settings › Shortcuts lists them: the
// shell's bindings in every mode, each with what its command does.

import type { ShellKeys } from "./host";

/** One key or gesture the shell binds, with what it does. */
export type DeskKey = {
  /** The binding mode it is in; `default` until a binding changes mode. */
  mode: string;
  /** The chord, touchpad gesture or edge swipe, in the shell's one spelling. */
  chord: string;
  /** What it runs, as words: `send-shell focus left`, `exec foot`, `mode resize`. */
  action: string;
  /**
   * What its command does, as the shell describes it, or `undefined` for an
   * `exec`, a `mode`, a hold, or a command the shell does not describe.
   */
  description: string | undefined;
  /** The other actions the same chord runs in the same mode. */
  clashes: string[];
};

/**
 * Every binding in `keys`, in the shell's order, described and with its
 * clashes. Extension commands join `keys` as a second source once the desktop
 * reports them.
 */
export const deskKeys = ({ bindings, commands }: ShellKeys): DeskKey[] =>
  bindings.map(({ action, chord, mode }) => ({
    action,
    chord,
    clashes: bindings
      .filter(
        (other) =>
          other.mode === mode &&
          other.chord === chord &&
          other.action !== action,
      )
      .map((other) => other.action),
    description: descriptionOf(action, commands),
    mode,
  }));

/** The keys whose chord, description, action or mode has `search`, ignoring case. */
export const matching = (
  keys: readonly DeskKey[],
  search: string,
): DeskKey[] => {
  const wanted = search.trim().toLowerCase();
  return keys.filter(({ action, chord, description, mode }) =>
    [action, chord, description, mode].some(
      (text) => text !== undefined && text.toLowerCase().includes(wanted),
    ),
  );
};

/** A word of a usage: its choices, and whether it may be left out. */
type Slot = { choices: string[]; optional: boolean };

/** What `action` does, when it sends the shell a command the shell describes. */
const descriptionOf = (
  action: string,
  commands: ShellKeys["commands"],
): string | undefined => {
  const [verb, ...words] = wordsOf(action);
  return verb === "send-shell"
    ? commands.find(({ usage }) => describes(slotsOf(usage), words))
        ?.description
    : undefined;
};

/** The words of `said`, split on spaces. */
const wordsOf = (said: string): string[] =>
  said.split(/\s+/).filter((word) => word !== "");

/**
 * The words of `usage`, as `domicile list-shell-commands` prints it: `a|b` is
 * a choice, `[...]` a word that may be left out, and `<name>` any word. As
 * `slots` in `platform/core/launch/src/shell_usage.rs`.
 */
const slotsOf = (usage: string): Slot[] =>
  wordsOf(usage).map((said) => {
    const inner = /^\[(.*)\]$/.exec(said)?.[1];
    return {
      choices: (inner ?? said).split("|"),
      optional: inner !== undefined,
    };
  });

/**
 * `words` are the whole of a command `slots` describe: `begun` in
 * `shell_usage.rs`, but for every word rather than a start.
 */
const describes = (
  slots: readonly Slot[],
  words: readonly string[],
): boolean => {
  const [slot, ...later] = slots;
  const [said, ...rest] = words;
  return slot === undefined
    ? said === undefined
    : (said !== undefined &&
        slot.choices.some((choice) => fits(choice, said)) &&
        describes(later, rest)) ||
        (slot.optional && describes(later, words));
};

/** `said` is `choice`, or a value for a `<placeholder>` in it. */
const fits = (choice: string, said: string): boolean =>
  /<[^>]*>/.test(choice) || choice === said;
