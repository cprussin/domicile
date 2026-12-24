// Every key and gesture on the desk, as Settings › Keyboard lists them: the
// shell's, extensions' commands and apps' global shortcuts, with what each
// takes from the others.

import type { DeskChord } from "./desk-chord";
import { deskChord } from "./desk-chord";
import { extensionCommandTitle } from "./extension-command-title";
import type { DeskKeys, ExtensionCommand, InstalledExtension } from "./host";

/** Who holds a key. */
export enum HolderKind {
  /** The shell, in one of its binding modes. */
  Shell,
  /** A browser extension. */
  Extension,
  /** An app, through the GlobalShortcuts portal. */
  App,
}

export const Holder = {
  App: (name: string) => ({ kind: HolderKind.App as const, name }),
  /** `blocked` when the command was refused the keys, and by whom. */
  Extension: (name: string, blocked: string | undefined) => ({
    blocked,
    kind: HolderKind.Extension as const,
    name,
  }),
  Shell: (mode: string) => ({ kind: HolderKind.Shell as const, mode }),
};

export type Holder = ReturnType<(typeof Holder)[keyof typeof Holder]>;

/** One key or gesture, and what it does. */
export type DeskKey = {
  holder: Holder;
  chord: DeskChord;
  /** What it does. */
  title: string;
  /** The shell's command, when the title is its description. */
  detail: string | undefined;
  /** What else has or wants the same keys, a sentence each. */
  clashes: string[];
};

type Held = Omit<DeskKey, "clashes">;

/** The shell's keys, then extensions', then apps', each with its clashes. */
export const deskKeys = (
  { apps, shell }: DeskKeys,
  extensions: readonly InstalledExtension[],
): DeskKey[] => {
  const held: Held[] = [
    ...shell.map(shellKey),
    ...extensions
      .filter(({ enabled }) => enabled)
      .flatMap(({ commands, name }) =>
        commands
          .filter(({ blocked, keys }) => keys !== "" || blocked !== undefined)
          .map((command) => extensionKey(name, command)),
      ),
    ...apps.map(({ app, chord, description }) => ({
      chord: deskChord(chord),
      detail: undefined,
      holder: Holder.App(app),
      title: description,
    })),
  ];
  return held.map((key) => ({ ...key, clashes: clashesOf(key, held) }));
};

/**
 * The keys with every word of `search` in what they do, their command, keys,
 * mode or holder. A word with a `+` is a chord, in any order: `shift+meta+h`.
 */
export const matching = (
  keys: readonly DeskKey[],
  search: string,
): DeskKey[] => {
  const words = search.toLowerCase().split(/\s+/);
  return keys.filter((key) =>
    words.every((word) =>
      word.includes("+") ? hasChord(key, word) : hasWord(key, word),
    ),
  );
};

/** The mode the shell starts in, which every other goes back to. */
export const USUAL_MODE = "default";

const shellKey = ({
  action,
  chord,
  description,
  mode,
}: DeskKeys["shell"][number]): Held => {
  const words = commandWords(action);
  return {
    chord: deskChord(chord),
    detail: description === undefined ? undefined : words,
    holder: Holder.Shell(mode),
    // Its first sentence: later ones are for agents and scripts.
    title: description?.split(/\.(?:\s|$)/)[0] ?? words,
  };
};

/** An action's words as a person reads them. */
const commandWords = (action: string): string => {
  const hold = /^hold (.*) \/ /.exec(action)?.[1];
  const [verb = "", ...rest] = action.split(" ");
  const said = rest.join(" ");
  if (hold !== undefined) {
    return `${commandWords(hold)}, until let go`;
  } else if (verb === "send-shell") {
    return said;
  } else if (verb === "exec") {
    return `Run ${said}`;
  } else {
    return said === USUAL_MODE
      ? "Back to the usual keys"
      : `Start ${said} mode`;
  }
};

const extensionKey = (extension: string, command: ExtensionCommand): Held => ({
  chord: deskChord(command.blocked?.keys ?? command.keys),
  detail: undefined,
  holder: Holder.Extension(extension, command.blocked?.holder),
  title: extensionCommandTitle(command),
});

/** What `key` shares its keys with, among every key `held`. */
const clashesOf = (key: Held, held: readonly Held[]): string[] => {
  const said = held
    .filter(
      (other) =>
        other !== key &&
        other.chord.spelled === key.chord.spelled &&
        !inOtherModes(key.holder, other.holder),
    )
    .map((other) => `${clash(key.holder, other.holder)} ${named(other)}`);
  // Keys the shell reserves for its page have no row to name.
  const blocked =
    key.holder.kind === HolderKind.Extension ? key.holder.blocked : undefined;
  return blocked === undefined || said.some((line) => line.startsWith(TAKEN))
    ? said
    : [...said, `${TAKEN} ${blocked}`];
};

const TAKEN = "Taken by";

/** Two of the shell's modes, which are never on at once. */
const inOtherModes = (one: Holder, other: Holder): boolean =>
  one.kind === HolderKind.Shell &&
  other.kind === HolderKind.Shell &&
  one.mode !== other.mode;

/**
 * What a key of `one`'s does about the same key of `other`'s. The desktop
 * grabs the shell's keys, in every mode, and apps', and runs both; an
 * extension gets only what is left.
 */
const clash = (one: Holder, other: Holder): string => {
  const oneIsLeft = one.kind === HolderKind.Extension;
  const otherIsLeft = other.kind === HolderKind.Extension;
  if (oneIsLeft && otherIsLeft) {
    if (other.blocked === undefined) {
      return one.blocked === undefined ? "Also runs" : TAKEN;
    } else {
      return "Also wanted by";
    }
  } else if (oneIsLeft) {
    return TAKEN;
  } else {
    return otherIsLeft ? "Keeps these keys from" : "Also runs";
  }
};

/** `key` as another's row names it: `Bitwarden: Fill in`. */
const named = ({ holder, title }: Held): string =>
  `${holder.kind === HolderKind.Shell ? "the desktop" : holder.name}: ${title}`;

const hasWord = ({ chord, detail, holder, title }: DeskKey, word: string) =>
  [
    title,
    detail,
    chord.shown,
    chord.spelled,
    holder.kind === HolderKind.Shell ? holder.mode : holder.name,
  ].some((text) => text?.toLowerCase().includes(word));

/** Whether a chord has every part of `typed`, whose last may be unfinished. */
const hasChord = ({ chord }: DeskKey, typed: string): boolean => {
  const parts = [chord.shown, chord.spelled].flatMap((text) =>
    text.toLowerCase().split("+"),
  );
  const wanted = typed
    .split("+")
    .map((part) => MODIFIER_NAMES.get(part) ?? part);
  return (
    wanted.slice(0, -1).every((part) => part === "" || parts.includes(part)) &&
    parts.some((part) => part.startsWith(wanted.at(-1) ?? ""))
  );
};

/** What else people call a modifier. */
const MODIFIER_NAMES: ReadonlyMap<string, string> = new Map([
  ["control", "ctrl"],
  ["super", "meta"],
  ["win", "meta"],
]);
