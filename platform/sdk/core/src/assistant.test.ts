import { describe, expect, it } from "bun:test";
import type { Result } from "@cprussin/option-result";
import { Err, Ok } from "@cprussin/option-result";

import type { AssistantState } from "./assistant";
import {
  AssistantAccount,
  AssistantAnswer,
  AssistantCall,
  AssistantEntry,
  AssistantFailureKind,
  AssistantPhase,
  AssistantProvider,
  AssistantStepStatus,
  assistant,
} from "./assistant";
import type {
  DbusBody,
  DbusCall,
  DbusSignal,
  Listened,
  Listening,
  SystemError,
} from "./system";
import { Listened as Heard, SystemErrorKind } from "./system";

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** What the service sends with nothing said, as its own tests hold it to. */
const QUIET = {
  account: { kind: "signed-out" },
  ask: null,
  call: null as unknown,
  entries: [] as unknown[],
  failure: null as unknown,
  keys: [] as string[],
  phase: "idle",
};

/** The service on the session bus, whose state and signal the test sends. */
const service = () => {
  const calls: DbusCall[] = [];
  const at = {
    answers: (): Promise<Result<DbusBody, SystemError>> =>
      Promise.resolve(Ok({ body: [JSON.stringify(at.state)], signature: "s" })),
    changes: undefined as
      | ReadableStreamDefaultController<Listened<DbusSignal>>
      | undefined,
    state: QUIET as object,
    stopped: false,
  };
  return {
    at,
    calls,
    change: (state: object) => {
      at.state = state;
      at.changes?.enqueue(
        Heard.Heard({
          body: [],
          interface: "com.domicile_desktop.Assistant1",
          member: "Changed",
          path: "/com/domicile_desktop/Assistant",
          sender: ":1.2",
          signature: "",
        }),
      );
    },
    domicile: {
      dbus: {
        call: (call: DbusCall) => {
          calls.push(call);
          return at.answers();
        },
        match: (): Promise<
          Result<Listening<Listened<DbusSignal>>, SystemError>
        > =>
          Promise.resolve(
            Ok({
              ended: Promise.resolve(Ok("stopped" as const)),
              items: new ReadableStream<Listened<DbusSignal>>({
                start: (controller) => {
                  at.changes = controller;
                },
              }),
              stop: () => {
                at.stopped = true;
              },
            }),
          ),
      },
    },
  };
};

describe("assistant", () => {
  it("tells the state, and again as it changes", async () => {
    const { at, change, domicile } = service();
    const heard: (AssistantState | undefined)[] = [];
    const stop = assistant(domicile).watch((state) => {
      heard.push(state);
    });
    await settle();
    change({
      account: { email: "you@example.com", kind: "signed-in" },
      ask: {
        again: null,
        id: "1",
        what: "Click “Send” on mail.example",
        wrote: ["2:30"],
      },
      call: { heard: "And then", kind: "on" },
      entries: [
        { kind: "you", text: "Tell Dana" },
        { kind: "did", status: "running", text: "Writing to Dana" },
        { kind: "said", text: "Almost." },
      ],
      failure: { detail: "refused", kind: "key" },
      keys: ["claude", "openrouter"],
      phase: "asking",
    });
    await settle();
    stop();

    expect(heard).toEqual([
      {
        account: AssistantAccount.SignedOut(),
        ask: undefined,
        call: undefined,
        entries: [],
        failure: undefined,
        keys: [],
        phase: AssistantPhase.Idle,
      },
      {
        account: AssistantAccount.SignedIn("you@example.com"),
        ask: {
          again: undefined,
          id: "1",
          what: "Click “Send” on mail.example",
          wrote: ["2:30"],
        },
        call: AssistantCall.On("And then"),
        entries: [
          AssistantEntry.You("Tell Dana"),
          AssistantEntry.Did("Writing to Dana", AssistantStepStatus.Running),
          AssistantEntry.Said("Almost."),
        ],
        failure: { detail: "refused", kind: AssistantFailureKind.Key },
        keys: [AssistantProvider.Claude, AssistantProvider.OpenRouter],
        phase: AssistantPhase.Asking,
      },
    ]);
    expect(at.stopped).toBe(true);
  });

  it("reads once for the changes that come while it reads", async () => {
    const { at, calls, change, domicile } = service();
    const reads: (() => void)[] = [];
    const answers = at.answers;
    at.answers = async () => {
      await new Promise<void>((resolve) => {
        reads.push(resolve);
      });
      return answers();
    };
    const heard: (AssistantState | undefined)[] = [];
    assistant(domicile).watch((state) => {
      heard.push(state);
    });
    await settle();
    for (const text of ["a", "ab", "abc"]) {
      change({ ...QUIET, entries: [{ kind: "said", text }] });
    }
    await settle();
    reads[0]?.();
    await settle();
    reads[1]?.();
    await settle();

    expect(calls).toHaveLength(2);
    expect(heard.at(-1)?.entries).toEqual([AssistantEntry.Said("abc")]);
  });

  it("tells nothing where the service is not installed", async () => {
    const { at, domicile } = service();
    at.answers = () =>
      Promise.resolve(
        Err({
          kind: SystemErrorKind.Dbus,
          message: "org.freedesktop.DBus.Error.ServiceUnknown: not provided",
        }),
      );
    const heard: (AssistantState | undefined)[] = [];
    assistant(domicile).watch((state) => {
      heard.push(state);
    });
    await settle();

    expect(heard).toEqual([undefined]);
    expect(await assistant(domicile).stop()).toEqual(Err("not provided"));
  });

  it("sends what the user asks and answers", async () => {
    const { at, calls, domicile } = service();
    at.answers = () =>
      Promise.resolve(Ok({ body: ["https://page.example"], signature: "s" }));
    const { answer, ask, signIn } = assistant(domicile);
    await ask({
      model: undefined,
      pass: "p",
      programs: true,
      text: "Tell Dana",
      window: "7",
      withheld: [],
    });
    await answer("1", AssistantAnswer.YesFromNowOn);

    expect(await signIn()).toEqual(Ok("https://page.example"));
    expect(calls.map(({ member }) => member)).toEqual([
      "Ask",
      "Answer",
      "SignIn",
    ]);
    expect(JSON.parse(String(calls[0]?.body?.[0]))).toEqual({
      pass: "p",
      programs: true,
      text: "Tell Dana",
      window: "7",
      withheld: [],
    });
    expect(calls[1]).toMatchObject({
      body: ["1", "yes-from-now-on"],
      signature: "ss",
    });
  });
});
