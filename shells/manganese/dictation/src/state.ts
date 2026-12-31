// What dictation is doing, for the desk to show.

/** How many of the newest levels the pill draws. */
export const LEVELS_KEPT = 18;

export enum DictationStateKind {
  Idle,
  Listening,
  Writing,
  Kept,
  Failed,
  Offered,
  OfferedTidying,
  Downloading,
  DownloadFailed,
  Ready,
}

/** Why what was said was not typed. */
export enum KeptBecause {
  /** The keyboard left the window it was in at the press. */
  WindowChanged,
  /** No window had the keyboard at the press. */
  NoWindow,
  /** The cursor left the words shown as they were said. */
  CursorMoved,
  /** The window refused it. */
  NotTyped,
}

export const DictationState = {
  /** The download stopped by itself; another goes on from there. */
  DownloadFailed: () => ({
    kind: DictationStateKind.DownloadFailed as const,
  }),
  /** The model downloads, `held` of its `bytes` here so far. */
  Downloading: (held: number, bytes: number) => ({
    bytes,
    held,
    kind: DictationStateKind.Downloading as const,
  }),
  /** The microphone could not be heard. */
  Failed: () => ({ kind: DictationStateKind.Failed as const }),
  Idle: () => ({ kind: DictationStateKind.Idle as const }),
  /** What was said was typed nowhere, so the user can copy it. */
  Kept: (text: string, because: KeptBecause) => ({
    because,
    kind: DictationStateKind.Kept as const,
    text,
  }),
  /**
   * The microphone is on, since `sinceMs`. `levels` are the newest
   * {@link LEVELS_KEPT}, each from 0 to 1, oldest first. `words` are those so
   * far that show nowhere else, or "".
   */
  Listening: (sinceMs: number, levels: readonly number[], words: string) => ({
    kind: DictationStateKind.Listening as const,
    levels,
    sinceMs,
    words,
  }),
  /** The first press: the models are not here, and are `bytes` big. */
  Offered: (bytes: number) => ({
    bytes,
    kind: DictationStateKind.Offered as const,
  }),
  /** Dictation works, but the model that tidies it, `bytes` big, is not here. */
  OfferedTidying: (bytes: number) => ({
    bytes,
    kind: DictationStateKind.OfferedTidying as const,
  }),
  /** The download ended, so the next press dictates. */
  Ready: () => ({ kind: DictationStateKind.Ready as const }),
  /**
   * The microphone is off, and what it heard is being written. `words` are as
   * for `Listening`.
   */
  Writing: (words: string) => ({
    kind: DictationStateKind.Writing as const,
    words,
  }),
};

export type DictationState = ReturnType<
  (typeof DictationState)[keyof typeof DictationState]
>;
