// Which card shows what the assistant is doing.

import type {
  AssistantAsk,
  AssistantEntry,
  AssistantState,
} from "@domicile-desktop/sdk/assistant";
import {
  AssistantAccountKind,
  AssistantEntryKind,
  AssistantFailureKind,
  AssistantPhase,
  AssistantStepStatus,
} from "@domicile-desktop/sdk/assistant";
import type { AssistingState, Talk } from "./state";
import { hasModel, ServiceKind, TalkKind, waitsForWords } from "./state";

/** Something the assistant did, as the service has it. */
export type Step = Extract<AssistantEntry, { kind: AssistantEntryKind.Did }>;

export enum CardKind {
  Closed,
  /** The service is not installed. */
  Missing,
  SignIn,
  SigningIn,
  /** Nothing said yet. */
  Compose,
  Talking,
  Working,
  Asking,
  Answered,
  Failed,
}

export const Card = {
  /** `did` says its last step worked, rather than that it only talked. */
  Answered: (answer: string, did: boolean) => ({
    answer,
    did,
    kind: CardKind.Answered as const,
  }),
  Asking: (ask: AssistantAsk) => ({ ask, kind: CardKind.Asking as const }),
  Closed: () => ({ kind: CardKind.Closed as const }),
  Compose: () => ({ kind: CardKind.Compose as const }),
  Failed: (why: AssistantFailureKind, detail: string) => ({
    detail,
    kind: CardKind.Failed as const,
    why,
  }),
  Missing: () => ({ kind: CardKind.Missing as const }),
  SignIn: () => ({ kind: CardKind.SignIn as const }),
  SigningIn: () => ({ kind: CardKind.SigningIn as const }),
  Talking: (talk: Exclude<Talk, { kind: TalkKind.Off }>) => ({
    kind: CardKind.Talking as const,
    talk,
  }),
  /** At `asked`, having done `steps` so far. */
  Working: (asked: string, steps: readonly Step[]) => ({
    asked,
    kind: CardKind.Working as const,
    steps,
  }),
};

export type Card = ReturnType<(typeof Card)[keyof typeof Card]>;

export const cardOf = (state: AssistingState): Card => {
  const { open, sending, service, talk } = state;
  if (service.kind === ServiceKind.Running && busy(service.state)) {
    return talk.kind === TalkKind.Off || waitsForWords(state)
      ? busyCard(service.state, sending)
      : Card.Talking(talk);
  } else if (!open) {
    return Card.Closed();
  } else if (talk.kind !== TalkKind.Off) {
    return Card.Talking(talk);
  } else if (sending === undefined) {
    switch (service.kind) {
      case ServiceKind.Starting: {
        return Card.Compose();
      }
      case ServiceKind.Missing: {
        return Card.Missing();
      }
      case ServiceKind.Running: {
        return idleCard(service.state);
      }
    }
  } else {
    return Card.Working(sending, []);
  }
};

/** Whether a turn is under way, which shows whether or not it was closed. */
export const busy = ({ phase }: AssistantState): boolean =>
  phase !== AssistantPhase.Idle;

const busyCard = (
  { ask, entries }: AssistantState,
  sending: string | undefined,
): Card => {
  if (ask !== undefined && sending === undefined) {
    return Card.Asking(ask);
  } else {
    const { asked, since } = lastTurn(entries);
    return Card.Working(sending ?? asked, stepsOf(since));
  }
};

const idleCard = (state: AssistantState): Card => {
  const { account, entries, failure } = state;
  if (
    failure !== undefined &&
    // Without the keyring there is no telling whether the user is signed in.
    (hasModel(state) || failure.kind === AssistantFailureKind.Keyring)
  ) {
    return Card.Failed(failure.kind, failure.detail);
  } else {
    switch (account.kind) {
      case AssistantAccountKind.Unknown: {
        return Card.Compose();
      }
      case AssistantAccountKind.SignedOut: {
        return hasModel(state) ? answered(entries) : Card.SignIn();
      }
      case AssistantAccountKind.SigningIn: {
        return Card.SigningIn();
      }
      case AssistantAccountKind.SignedIn: {
        return answered(entries);
      }
    }
  }
};

/** What it said last to what the user asked last, if anything. */
export const lastAnswer = (
  entries: readonly AssistantEntry[],
): string | undefined =>
  lastTurn(entries).since.findLast(
    ({ kind }) => kind === AssistantEntryKind.Said,
  )?.text;

const answered = (entries: readonly AssistantEntry[]): Card => {
  const { since } = lastTurn(entries);
  return entries.length === 0
    ? Card.Compose()
    : Card.Answered(
        lastAnswer(entries) ?? "",
        stepsOf(since).at(-1)?.status === AssistantStepStatus.Done,
      );
};

const stepsOf = (entries: readonly AssistantEntry[]): readonly Step[] =>
  entries.filter((entry) => entry.kind === AssistantEntryKind.Did);

/** What the user asked last, and all that came of it. */
const lastTurn = (
  entries: readonly AssistantEntry[],
): { asked: string; since: readonly AssistantEntry[] } => {
  const at = entries.findLastIndex(
    ({ kind }) => kind === AssistantEntryKind.You,
  );
  return { asked: entries[at]?.text ?? "", since: entries.slice(at + 1) };
};
