import { describe, expect, it } from "bun:test";
import type { AssistantState } from "@domicile-desktop/sdk/assistant";
import {
  AssistantAccount,
  AssistantEntry,
  AssistantFailureKind,
  AssistantPhase,
  AssistantProvider,
  AssistantStepStatus,
} from "@domicile-desktop/sdk/assistant";
import { Card, cardOf } from "./card";
import type { AssistingState } from "./state";
import { ListensUntil, Service, Talk, Voice } from "./state";

const said = (state: Partial<AssistantState>): Service =>
  Service.Running({
    account: AssistantAccount.SignedIn("you@example.com"),
    ask: undefined,
    call: undefined,
    entries: [],
    failure: undefined,
    keys: [],
    phase: AssistantPhase.Idle,
    ...state,
  });

const card = (state: Partial<AssistingState>) =>
  cardOf({
    calling: false,
    draft: "",
    handsFree: false,
    notice: undefined,
    open: true,
    sending: undefined,
    service: said({}),
    shares: true,
    talk: Talk.Off(),
    typing: true,
    voice: Voice.Quiet(),
    window: undefined,
    ...state,
  });

const READ = AssistantEntry.Did("Read the email", AssistantStepStatus.Done);
const MOVING = AssistantEntry.Did("Move it", AssistantStepStatus.Running);
const ASK = { again: undefined, id: "1", what: "Send", wrote: [] };

describe(cardOf, () => {
  it("shows nothing until it is opened", () => {
    expect(card({ open: false })).toEqual(Card.Closed());
  });

  it("takes words while the service starts, and says when there is none", () => {
    expect(card({ service: Service.Starting() })).toEqual(Card.Compose());
    expect(card({ service: Service.Missing() })).toEqual(Card.Missing());
  });

  it("asks a user who is signed out to sign in", () => {
    expect(
      card({ service: said({ account: AssistantAccount.SignedOut() }) }),
    ).toEqual(Card.SignIn());
    expect(
      card({ service: said({ account: AssistantAccount.SigningIn() }) }),
    ).toEqual(Card.SigningIn());
  });

  it("takes an API key in place of a sign-in", () => {
    const keyed = {
      account: AssistantAccount.SignedOut(),
      keys: [AssistantProvider.Claude],
    };
    expect(card({ service: said(keyed) })).toEqual(Card.Compose());
    expect(
      card({
        service: said({
          ...keyed,
          failure: { detail: "no", kind: AssistantFailureKind.Key },
        }),
      }),
    ).toEqual(Card.Failed(AssistantFailureKind.Key, "no"));
  });

  it("blames the keyring before it asks for a sign-in", () => {
    expect(
      card({
        service: said({
          account: AssistantAccount.SignedOut(),
          failure: { detail: "locked", kind: AssistantFailureKind.Keyring },
        }),
      }),
    ).toEqual(Card.Failed(AssistantFailureKind.Keyring, "locked"));
  });

  it("shows a turn under way though it was closed, with its own steps", () => {
    expect(
      card({
        open: false,
        service: said({
          entries: [
            AssistantEntry.You("First"),
            AssistantEntry.Did("Old", AssistantStepStatus.Done),
            AssistantEntry.You("Second"),
            READ,
            AssistantEntry.Said("Now I move it."),
            MOVING,
          ],
          phase: AssistantPhase.Working,
        }),
      }),
    ).toEqual(Card.Working("Second", [READ, MOVING]));
  });

  it("shows what was sent before the service has it", () => {
    expect(card({ sending: "Do it" })).toEqual(Card.Working("Do it", []));
  });

  it("asks about a risky step, unless the user is changing course", () => {
    const service = said({ ask: ASK, phase: AssistantPhase.Asking });
    expect(card({ open: false, service })).toEqual(Card.Asking(ASK));
    expect(card({ sending: "No, wait", service })).toEqual(
      Card.Working("No, wait", []),
    );
    const waits = Talk.Listening(ListensUntil.Pause, [], undefined);
    expect(card({ handsFree: true, service, talk: waits })).toEqual(
      card({ service }),
    );
    const begun = Talk.Listening(ListensUntil.Pause, [], "");
    expect(card({ handsFree: true, service, talk: begun })).toEqual(
      Card.Talking(begun),
    );
    expect(card({ service, talk: Talk.Writing("") })).toEqual(
      Card.Talking(Talk.Writing("")),
    );
  });

  it("ends with the last thing it said, and whether it did anything", () => {
    expect(
      card({
        service: said({
          entries: [
            AssistantEntry.You("Move it"),
            AssistantEntry.Said("I will."),
            READ,
            AssistantEntry.Said("It is moved."),
          ],
        }),
      }),
    ).toEqual(Card.Answered("It is moved.", true));
    expect(
      card({
        service: said({
          entries: [
            AssistantEntry.You("Hi"),
            READ,
            AssistantEntry.You("Which one?"),
            AssistantEntry.Said("The first."),
          ],
        }),
      }),
    ).toEqual(Card.Answered("The first.", false));
  });

  it("says why it could not", () => {
    expect(
      card({
        service: said({
          entries: [AssistantEntry.You("Hi")],
          failure: { detail: "503", kind: AssistantFailureKind.Refused },
        }),
      }),
    ).toEqual(Card.Failed(AssistantFailureKind.Refused, "503"));
  });
});
