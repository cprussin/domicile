// Push-to-talk dictation. Holding a chord starts a speech recognizer and
// letting it go stops it. What was said goes into the browser window that had
// the keyboard at the press, if that window still has it.

import type { Result } from "@cprussin/option-result";
import { Ok } from "@cprussin/option-result";
import { KeyAction } from "@domicile-desktop/sdk/key-action";
import type { ShellKeybindings } from "@domicile-desktop/sdk/own-keybindings";
import { spelled } from "@domicile-desktop/sdk/own-keybindings";

/** What the chord's press sends the shell, as `domicile send-shell` would. */
const DICTATION_START = ["dictation", "start"] as const;

/** What the chord's release sends the shell. */
const DICTATION_STOP = ["dictation", "stop"] as const;

/**
 * A spelled chord that holds Ctrl, Alt or Meta. Without one the key would
 * type into the window while it is held.
 */
const HELD_MODIFIER = /(^|\+)(Ctrl|Alt|Meta)\+/;

/**
 * Binds `chord` to start dictation on its press and stop it on its release.
 * Throws for a chord that holds no Ctrl, Alt or Meta.
 */
export const dictationKeybindings = (chord: string): ShellKeybindings => {
  if (HELD_MODIFIER.test(spelled(chord))) {
    return {
      keybindings: {
        [chord]: KeyAction.Hold(
          KeyAction.SendShell(DICTATION_START),
          KeyAction.SendShell(DICTATION_STOP),
        ),
      },
    };
  } else {
    throw new Error(
      `manganese: dictation chord ${JSON.stringify(chord)} needs Ctrl, Alt or Meta held, or its key would type into the window too`,
    );
  }
};

/**
 * A browser window by the id `domicile list-windows` prints, and the view in
 * it that has the keyboard, when one does.
 */
export type DictationDestination = {
  window: string;
  view: string | undefined;
};

/** The command that types `text` into `destination`, with no Enter after it. */
export const insertTextArgv = (
  { view, window }: DictationDestination,
  text: string,
): readonly string[] => [
  "domicile",
  "devtools",
  "--window",
  window,
  ...(view === undefined ? [] : ["--view", view]),
  "Input.insertText",
  JSON.stringify({ text }),
];

/**
 * A speech recognizer the user configures; manganese ships none. `stop` gives
 * what was said and `cancel` drops it.
 */
export type DictationRecognizer<E> = {
  start: () => Promise<Result<void, E>>;
  stop: () => Promise<Result<string, E>>;
  cancel: () => Promise<Result<void, E>>;
};

/** What a dictation is doing, for an indicator to show. */
export enum DictationPhase {
  Idle,
  Listening,
  Transcribing,
}

/** How a dictation ended. */
export enum DictationEndKind {
  Inserted,
  Kept,
  Nothing,
}

export const DictationEnd = {
  /** The text went into the destination. */
  Inserted: (text: string) => ({
    kind: DictationEndKind.Inserted as const,
    text,
  }),
  /**
   * The keyboard left the destination after the press, so the text went
   * nowhere and the caller still has it.
   */
  Kept: (text: string) => ({ kind: DictationEndKind.Kept as const, text }),
  /** No dictation was running, or nothing was said. */
  Nothing: () => ({ kind: DictationEndKind.Nothing as const }),
};

export type DictationEnd = ReturnType<
  (typeof DictationEnd)[keyof typeof DictationEnd]
>;

/** What a dictation runs on. */
export type DictationParts<E> = {
  recognizer: DictationRecognizer<E>;
  /**
   * The browser window that has the keyboard, `undefined` when none does or
   * the desk is locked.
   */
  focused: () => DictationDestination | undefined;
  /** Types `text` into `destination`, as running `insertTextArgv` does. */
  insert: (
    destination: DictationDestination,
    text: string,
  ) => Promise<Result<void, E>>;
  onPhase: (phase: DictationPhase) => void;
};

/** The chord's press and release, and a cancel for a dictation running. */
export type Dictation<E> = {
  /** Starts listening. `Ok(false)` when nothing started. */
  press: () => Promise<Result<boolean, E>>;
  release: () => Promise<Result<DictationEnd, E>>;
  cancel: () => Promise<Result<void, E>>;
};

/** A dictation between its press and its release or cancel. */
type Session<E> = {
  destination: DictationDestination;
  started: Promise<Result<void, E>>;
};

/**
 * Dictation over `parts`. The destination is frozen at the press and checked
 * again before the text goes in.
 */
export const createDictation = <E>(parts: DictationParts<E>): Dictation<E> => {
  const state: { phase: DictationPhase; session: Session<E> | undefined } = {
    phase: DictationPhase.Idle,
    session: undefined,
  };
  const enter = (phase: DictationPhase) => {
    state.phase = phase;
    parts.onPhase(phase);
  };
  return {
    cancel: async (): Promise<Result<void, E>> => {
      const { session } = state;
      if (session === undefined) {
        return Ok<void, E>(undefined);
      } else {
        state.session = undefined;
        const canceled = await (await session.started).andThenAsync(() =>
          parts.recognizer.cancel(),
        );
        enter(DictationPhase.Idle);
        return canceled;
      }
    },
    press: async (): Promise<Result<boolean, E>> => {
      const destination = parts.focused();
      if (state.phase !== DictationPhase.Idle || destination === undefined) {
        return Ok<boolean, E>(false);
      } else {
        const session = { destination, started: parts.recognizer.start() };
        state.session = session;
        enter(DictationPhase.Listening);
        const started = await session.started;
        // A release or cancel that ran meanwhile has taken the session and
        // ends it.
        if (started.isErr() && state.session === session) {
          state.session = undefined;
          enter(DictationPhase.Idle);
        }
        return started.map(() => true);
      }
    },
    release: async (): Promise<Result<DictationEnd, E>> => {
      const { session } = state;
      if (session === undefined) {
        return Ok<DictationEnd, E>(DictationEnd.Nothing());
      } else {
        state.session = undefined;
        enter(DictationPhase.Transcribing);
        const said = await (await session.started).andThenAsync(() =>
          parts.recognizer.stop(),
        );
        const end = await said.andThenAsync((text) =>
          settle(parts, session.destination, text),
        );
        enter(DictationPhase.Idle);
        return end;
      }
    },
  };
};

/** Puts `text` into `destination` if it still has the keyboard. */
const settle = async <E>(
  { focused, insert }: Pick<DictationParts<E>, "focused" | "insert">,
  destination: DictationDestination,
  text: string,
): Promise<Result<DictationEnd, E>> => {
  if (text.trim() === "") {
    return Ok<DictationEnd, E>(DictationEnd.Nothing());
  } else if (sameDestination(destination, focused())) {
    return (await insert(destination, text)).map(
      (): DictationEnd => DictationEnd.Inserted(text),
    );
  } else {
    return Ok<DictationEnd, E>(DictationEnd.Kept(text));
  }
};

const sameDestination = (
  frozen: DictationDestination,
  current: DictationDestination | undefined,
): boolean =>
  current !== undefined &&
  current.window === frozen.window &&
  current.view === frozen.view;
