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
export type DictationRecognizer<E extends NonNullable<unknown>> = {
  start: () => Promise<Result<"started", E>>;
  stop: () => Promise<Result<string, E>>;
  cancel: () => Promise<Result<"canceled", E>>;
};

/** What a dictation is doing, for an indicator to show. */
export enum DictationPhase {
  Idle,
  Listening,
  Transcribing,
}

/** How a press of the chord went. */
export enum DictationStart {
  /** The recognizer is listening. */
  Started,
  /** A dictation was already running, so the press started nothing. */
  Busy,
  /** No browser window had the keyboard to take the text. */
  NoDestination,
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
  /** No dictation was running, it was canceled, or nothing was said. */
  Nothing: () => ({ kind: DictationEndKind.Nothing as const }),
};

export type DictationEnd = ReturnType<
  (typeof DictationEnd)[keyof typeof DictationEnd]
>;

/** What a dictation runs on. */
export type DictationParts<E extends NonNullable<unknown>> = {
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
  ) => Promise<Result<"inserted", E>>;
  onPhase: (phase: DictationPhase) => void;
};

/** The chord's press and release, and a cancel for a dictation running. */
export type Dictation<E extends NonNullable<unknown>> = {
  press: () => Promise<Result<DictationStart, E>>;
  release: () => Promise<Result<DictationEnd, E>>;
  /**
   * Ends the dictation running without inserting anything. Before the
   * release it cancels the recognizer; between the release and the text it
   * drops the text when it comes.
   */
  cancel: () => Promise<Result<"canceled", E>>;
};

/** A dictation between its press and its release or cancel. */
type Session<E extends NonNullable<unknown>> = {
  destination: DictationDestination;
  started: Promise<Result<"started", E>>;
};

/** A dictation between its release and its text going in. */
type Ending = {
  canceled: boolean;
  destination: DictationDestination;
};

/**
 * Dictation over `parts`. The destination is frozen at the press and checked
 * again before the text goes in.
 */
export const createDictation = <E extends NonNullable<unknown>>(
  parts: DictationParts<E>,
): Dictation<E> => {
  const state: {
    ending: Ending | undefined;
    phase: DictationPhase;
    session: Session<E> | undefined;
  } = {
    ending: undefined,
    phase: DictationPhase.Idle,
    session: undefined,
  };
  const enter = (phase: DictationPhase) => {
    state.phase = phase;
    parts.onPhase(phase);
  };
  return {
    cancel: async (): Promise<Result<"canceled", E>> => {
      const { ending, session } = state;
      if (session !== undefined) {
        state.session = undefined;
        const canceled = await (await session.started).andThenAsync(() =>
          parts.recognizer.cancel(),
        );
        enter(DictationPhase.Idle);
        return canceled;
      } else if (ending !== undefined) {
        // The release has asked for the text; it is dropped when it comes.
        ending.canceled = true;
        return Ok<"canceled", E>("canceled");
      } else {
        return Ok<"canceled", E>("canceled");
      }
    },
    press: async (): Promise<Result<DictationStart, E>> => {
      const destination = parts.focused();
      if (state.phase !== DictationPhase.Idle) {
        return Ok<DictationStart, E>(DictationStart.Busy);
      } else if (destination === undefined) {
        return Ok<DictationStart, E>(DictationStart.NoDestination);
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
        return started.map((): DictationStart => DictationStart.Started);
      }
    },
    release: async (): Promise<Result<DictationEnd, E>> => {
      const { session } = state;
      if (session === undefined) {
        return Ok<DictationEnd, E>(DictationEnd.Nothing());
      } else {
        const ending: Ending = {
          canceled: false,
          destination: session.destination,
        };
        state.session = undefined;
        state.ending = ending;
        enter(DictationPhase.Transcribing);
        const said = await (await session.started).andThenAsync(() =>
          parts.recognizer.stop(),
        );
        const end = await said.andThenAsync((text) =>
          settle(parts, ending, text),
        );
        state.ending = undefined;
        enter(DictationPhase.Idle);
        return end;
      }
    },
  };
};

/**
 * Puts what was said, trimmed, into the destination if it still has the
 * keyboard and no cancel came first.
 */
const settle = async <E extends NonNullable<unknown>>(
  { focused, insert }: Pick<DictationParts<E>, "focused" | "insert">,
  { canceled, destination }: Ending,
  said: string,
): Promise<Result<DictationEnd, E>> => {
  const text = said.trim();
  if (canceled || text === "") {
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
