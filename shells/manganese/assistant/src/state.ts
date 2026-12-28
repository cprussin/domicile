// What the assistant's card knows, for the desk to show.

import type { AssistantState } from "@domicile-desktop/sdk/assistant";
import { AssistantAccountKind } from "@domicile-desktop/sdk/assistant";
import type { DeskWindow } from "./desk-window";

/** How many of the newest levels the card draws. */
export const LEVELS_KEPT = 18;

export enum ServiceKind {
  /** It has not answered yet. */
  Starting,
  /** It is not installed. */
  Missing,
  Running,
}

/** The `domicile-assistant` service. */
export const Service = {
  Missing: () => ({ kind: ServiceKind.Missing as const }),
  Running: (state: AssistantState) => ({
    kind: ServiceKind.Running as const,
    state,
  }),
  Starting: () => ({ kind: ServiceKind.Starting as const }),
};

export type Service = ReturnType<(typeof Service)[keyof typeof Service]>;

export enum TalkKind {
  Off,
  /** The microphone is being turned on. */
  Starting,
  Listening,
  /** The microphone is off, and what it heard is being written. */
  Writing,
}

/** What ends listening. */
export enum ListensUntil {
  /** The chord is let go. */
  Release,
  /** A press on the card. */
  Press,
  /** The user pauses. */
  Pause,
}

/** Talking to it. */
export const Talk = {
  /**
   * The microphone is on. `levels` run from 0 to 1, oldest first, and `words`
   * are what was said so far, which can still change: `undefined` until someone
   * speaks, when it waits for that.
   */
  Listening: (
    until: ListensUntil,
    levels: readonly number[],
    words: string | undefined,
  ) => ({
    kind: TalkKind.Listening as const,
    levels,
    until,
    words,
  }),
  Off: () => ({ kind: TalkKind.Off as const }),
  Starting: () => ({ kind: TalkKind.Starting as const }),
  Writing: (words: string) => ({ kind: TalkKind.Writing as const, words }),
};

export type Talk = ReturnType<(typeof Talk)[keyof typeof Talk]>;

/**
 * Whether the microphone waits, hands-free, for the user to speak. Until then
 * they can do and see all they could without it.
 */
export const waitsForWords = ({
  handsFree,
  talk,
}: Pick<AssistingState, "handsFree" | "talk">): boolean =>
  handsFree &&
  (talk.kind === TalkKind.Starting ||
    (talk.kind === TalkKind.Listening && talk.words === undefined));

export enum NoticeKind {
  NotSent,
  NotHeard,
  NotSignedIn,
  NoKeyToCall,
  SpeechNotDownloaded,
}

/** Something that did not work, said above the text box. */
export const Notice = {
  /** A call needs an OpenAI API key, and there is none. */
  NoKeyToCall: () => ({ kind: NoticeKind.NoKeyToCall as const }),
  /** The microphone could not be heard. */
  NotHeard: () => ({ kind: NoticeKind.NotHeard as const }),
  /** The service refused what was asked. */
  NotSent: () => ({ kind: NoticeKind.NotSent as const }),
  /** The sign-in page could not be opened. */
  NotSignedIn: () => ({ kind: NoticeKind.NotSignedIn as const }),
  /** The speech model is not here, and is `bytes` big. */
  SpeechNotDownloaded: (bytes: number) => ({
    bytes,
    kind: NoticeKind.SpeechNotDownloaded as const,
  }),
};

export type Notice = ReturnType<(typeof Notice)[keyof typeof Notice]>;

export enum VoiceKind {
  Quiet,
  Speaking,
  /** What it speaks with is not here, and the user may download it. */
  Offered,
  Downloading,
  /** The download failed, and the user may try again. */
  NotDownloaded,
}

/** Reading its answers aloud. Sizes are in bytes. */
export const Voice = {
  Downloading: (held: number, bytes: number) => ({
    bytes,
    held,
    kind: VoiceKind.Downloading as const,
  }),
  NotDownloaded: () => ({ kind: VoiceKind.NotDownloaded as const }),
  Offered: (bytes: number) => ({ bytes, kind: VoiceKind.Offered as const }),
  Quiet: () => ({ kind: VoiceKind.Quiet as const }),
  Speaking: () => ({ kind: VoiceKind.Speaking as const }),
};

export type Voice = ReturnType<(typeof Voice)[keyof typeof Voice]>;

export type AssistingState = {
  readonly service: Service;
  /** Whether the user has it up. A turn under way shows without it. */
  readonly open: boolean;
  /** Whether it has the keyboard. */
  readonly typing: boolean;
  /** What is in the text box, kept while it is closed. */
  readonly draft: string;
  /** What was sent, until the service says it has it. */
  readonly sending: string | undefined;
  readonly talk: Talk;
  /** Whether it listens all the while, but as it asks about a step. */
  readonly handsFree: boolean;
  /** Whether hands-free is a call to a voice model. */
  readonly calling: boolean;
  readonly voice: Voice;
  readonly notice: Notice | undefined;
  /** The window the user was in when they called it, if it may be shared. */
  readonly window: DeskWindow | undefined;
  /** Whether it is told of {@link AssistingState.window}. */
  readonly shares: boolean;
};

/** Whether it has a model to think with, once it is `running`. */
export const hasModel = ({
  account,
  keys,
}: Pick<AssistantState, "account" | "keys">): boolean =>
  account.kind === AssistantAccountKind.SignedIn || keys.length > 0;

/** Whether the user can ask it something. */
export const canAsk = (service: Service): boolean =>
  service.kind === ServiceKind.Running && hasModel(service.state);
