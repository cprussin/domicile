// The desk's assistant, through the `domicile-assistant` service on the
// session bus. See docs/ASSISTANT.md.

import type { Result } from "@cprussin/option-result";
import { z } from "zod";

import type { Dbus } from "./desktop/dbus";
import type { DbusSignal, Listened } from "./system";
import { Bus, WatchState } from "./system";

const SERVICE = "com.domicile_desktop.Assistant";
const PATH = "/com/domicile_desktop/Assistant";
const INTERFACE = "com.domicile_desktop.Assistant1";

/** The user's ChatGPT sign-in. */
export enum AssistantAccountKind {
  /** The keyring has not said yet. */
  Unknown,
  SignedOut,
  /** The sign-in page is open. */
  SigningIn,
  SignedIn,
}

export const AssistantAccount = {
  SignedIn: (email: string | undefined) => ({
    email,
    kind: AssistantAccountKind.SignedIn as const,
  }),
  SignedOut: () => ({ kind: AssistantAccountKind.SignedOut as const }),
  SigningIn: () => ({ kind: AssistantAccountKind.SigningIn as const }),
  Unknown: () => ({ kind: AssistantAccountKind.Unknown as const }),
};

export type AssistantAccount = ReturnType<
  (typeof AssistantAccount)[keyof typeof AssistantAccount]
>;

/** Who runs models the user can use with an API key of their own. */
export enum AssistantProvider {
  OpenAI,
  Claude,
  Gemini,
  OpenRouter,
}

/** What it is doing. */
export enum AssistantPhase {
  Idle,
  /** Thinking, or using the desk. */
  Working,
  /** Waiting on the user, about {@link AssistantState.ask}. */
  Asking,
}

export enum AssistantStepStatus {
  Running,
  Done,
  /** It did not work, or the user did not allow it. */
  Failed,
}

export enum AssistantEntryKind {
  /** What the user asked. */
  You,
  /** What the assistant said, growing as it comes. */
  Said,
  /** Something it did on the desk, in its own words. */
  Did,
}

export const AssistantEntry = {
  Did: (text: string, status: AssistantStepStatus) => ({
    kind: AssistantEntryKind.Did as const,
    status,
    text,
  }),
  Said: (text: string) => ({ kind: AssistantEntryKind.Said as const, text }),
  You: (text: string) => ({ kind: AssistantEntryKind.You as const, text }),
};

export type AssistantEntry = ReturnType<
  (typeof AssistantEntry)[keyof typeof AssistantEntry]
>;

/** Why the last thing the user asked for did not get done. */
export enum AssistantFailureKind {
  SignedOut,
  /** The ChatGPT plan's use is spent for now. */
  LimitReached,
  Unreachable,
  /** Whoever runs the model answered with an error. */
  Refused,
  /** The user kept it off the desk, or the desk's tools broke. */
  Desk,
  /** The keyring is locked or missing. */
  Keyring,
  /** Whoever runs the model does not take the user's API key. */
  Key,
  /** The microphone or the speakers can't be used for a call. */
  Sound,
}

export enum AssistantCallKind {
  Connecting,
  /** Both hear each other. */
  On,
}

/** Talking with a voice model, which has the assistant do what they want. */
export const AssistantCall = {
  Connecting: () => ({ kind: AssistantCallKind.Connecting as const }),
  /** `heard` is what the user says now, until it is asked for as an entry. */
  On: (heard: string) => ({ heard, kind: AssistantCallKind.On as const }),
};

export type AssistantCall = ReturnType<
  (typeof AssistantCall)[keyof typeof AssistantCall]
>;

/** A step that waits for the user. */
export type AssistantAsk = {
  /** Answers this ask and no other. */
  readonly id: string;
  /** The step, as the desk read it off the window. */
  readonly what: string;
  /** What the assistant typed in that window since the last such step. */
  readonly wrote: readonly string[];
  /**
   * The steps a yes could cover from here on, such as `typing and addresses on
   * mail.example`: `what` itself when it is only that one. `undefined` for one
   * that sends, pays or deletes, which always asks.
   */
  readonly again: string | undefined;
};

/** What the user says to a step that waits. */
export enum AssistantAnswer {
  No,
  Yes,
  /** Yes, and to each step `again` covers, until the conversation is cleared. */
  YesFromNowOn,
}

export type AssistantState = {
  readonly account: AssistantAccount;
  /** Whose models it can use with the user's API key. */
  readonly keys: readonly AssistantProvider[];
  readonly phase: AssistantPhase;
  /** The conversation, oldest first. */
  readonly entries: readonly AssistantEntry[];
  readonly ask: AssistantAsk | undefined;
  readonly call: AssistantCall | undefined;
  readonly failure:
    | { readonly kind: AssistantFailureKind; readonly detail: string }
    | undefined;
};

/** What the user asks, and what they allow. */
export type AssistantRequest = {
  readonly text: string;
  /** The id of the window they are in, which the assistant is told of. */
  readonly window: string | undefined;
  /** The windows it may not see. */
  readonly withheld: readonly string[];
  /** Whether it may run programs, read files and run code in pages. */
  readonly programs: boolean;
  /**
   * What the desk's dialog for it comes with, as its body's `pass`: a random
   * id the shell can know it by and answer for a user who agreed already.
   * Without one, the user answers.
   */
  readonly pass: string | undefined;
  /**
   * What to think with: `openai`, `claude`, `gemini` or `openrouter` for the
   * usual model of each, or a model id. Without one, the assistant's own pick.
   */
  readonly model: string | undefined;
};

export type Assistant = {
  /**
   * Tells `listener` the state now and after each change, or `undefined`
   * where the service is not installed. Starts the service, and so may ask the
   * user to unlock their keyring: watch once something shows it. Answers what
   * stops it.
   */
  watch: (listener: (state: AssistantState | undefined) => void) => () => void;
  /** Starts a turn, or joins the one under way. */
  ask: (request: AssistantRequest) => Promise<Result<"done", string>>;
  /** Answers the step asked about as `id`. */
  answer: (
    id: string,
    answer: AssistantAnswer,
  ) => Promise<Result<"done", string>>;
  /**
   * Calls a voice model with the user's OpenAI API key, or keeps the call
   * under way going: call again at least every 15 seconds, as one that is not
   * kept ends after 30. What the user wants done is asked for as `request`,
   * with their words as its text. Give each its own pass.
   */
  call: (
    request: Omit<AssistantRequest, "text">,
  ) => Promise<Result<"done", string>>;
  /** Ends the call. What it had the assistant do goes on. */
  hangUp: () => Promise<Result<"done", string>>;
  stop: () => Promise<Result<"done", string>>;
  /** Stops, and forgets the conversation. */
  clear: () => Promise<Result<"done", string>>;
  /** Starts signing in, answering the page to open. */
  signIn: () => Promise<Result<string, string>>;
  cancelSignIn: () => Promise<Result<"done", string>>;
  signOut: () => Promise<Result<"done", string>>;
};

/** What {@link assistant} needs of the desktop. */
export type AssistantDesktop = {
  readonly dbus: Pick<Dbus, "call" | "match">;
};

export const assistant = (domicile: AssistantDesktop): Assistant => ({
  answer: (id, answer) =>
    told(domicile, "Answer", { body: [id, ANSWERS[answer]], signature: "ss" }),
  ask: (request) =>
    told(domicile, "Ask", {
      body: [JSON.stringify(request)],
      signature: "s",
    }),
  call: (request) =>
    told(domicile, "Call", {
      body: [JSON.stringify({ ...request, text: "" })],
      signature: "s",
    }),
  cancelSignIn: () => told(domicile, "CancelSignIn"),
  clear: () => told(domicile, "Clear"),
  hangUp: () => told(domicile, "HangUp"),
  signIn: async () =>
    (await call(domicile, "SignIn")).map((body) => TEXT.parse(body)[0]),
  signOut: () => told(domicile, "SignOut"),
  stop: () => told(domicile, "Stop"),
  watch: (listener) => {
    const watch = new WatchState<Listened<DbusSignal>>();
    follow(domicile, watch, listener).catch(raise);
    return () => {
      watch.stop();
    };
  },
});

type Arguments = { signature: string; body: readonly unknown[] };

const call = async (
  domicile: AssistantDesktop,
  member: string,
  args?: Arguments,
): Promise<Result<readonly unknown[], string>> =>
  (
    await domicile.dbus.call({
      bus: Bus.Session,
      destination: SERVICE,
      interface: INTERFACE,
      member,
      path: PATH,
      ...args,
    })
  )
    .map(({ body }) => body)
    // Without the D-Bus error's name.
    .mapErr(({ message }) => message.replace(/^[\w.]+: /, ""));

const told = async (
  domicile: AssistantDesktop,
  member: string,
  args?: Arguments,
): Promise<Result<"done", string>> =>
  (await call(domicile, member, args)).map(() => "done" as const);

/** Tells `listener` the state, and again whenever it changed. */
const follow = async (
  domicile: AssistantDesktop,
  watch: WatchState<Listened<DbusSignal>>,
  listener: (state: AssistantState | undefined) => void,
): Promise<void> => {
  const tell = async () => {
    const state = await read(domicile);
    if (!watch.stopped) {
      listener(state);
    }
  };
  const matched = await domicile.dbus.match({
    bus: Bus.Session,
    interface: INTERFACE,
    member: "Changed",
    path: PATH,
  });
  await matched.match({
    Err: tell,
    Ok: async (listening) => {
      watch.listen(listening);
      const refresh = latest(tell);
      refresh();
      const reader = listening.items.getReader();
      for (
        let next = await reader.read();
        !next.done;
        next = await reader.read()
      ) {
        refresh();
      }
    },
  });
};

const read = async (
  domicile: AssistantDesktop,
): Promise<AssistantState | undefined> =>
  (await call(domicile, "State")).match<AssistantState | undefined>({
    Err: () => undefined,
    Ok: (body) => STATE.parse(JSON.parse(TEXT.parse(body)[0])),
  });

/**
 * `tell`, run once for all the calls that come while it runs: each word the
 * assistant says is a change, and one read answers them all.
 */
const latest = (tell: () => Promise<void>): (() => void) => {
  const at = { again: false, telling: false };
  const refresh = () => {
    if (at.telling) {
      at.again = true;
    } else {
      at.again = false;
      at.telling = true;
      tell()
        .finally(() => {
          at.telling = false;
          if (at.again) {
            refresh();
          }
        })
        .catch(raise);
    }
  };
  return refresh;
};

/** A state this SDK can't read is a bug in one of the two, so it is thrown. */
const raise = (why: unknown): void => {
  queueMicrotask(() => {
    throw why;
  });
};

const TEXT = z.tuple([z.string()]);

const ACCOUNT = z
  .discriminatedUnion("kind", [
    z.object({ kind: z.literal("unknown") }),
    z.object({ kind: z.literal("signed-out") }),
    z.object({ kind: z.literal("signing-in") }),
    z.object({ email: z.string().nullable(), kind: z.literal("signed-in") }),
  ])
  .transform((account): AssistantAccount => {
    switch (account.kind) {
      case "unknown": {
        return AssistantAccount.Unknown();
      }
      case "signed-out": {
        return AssistantAccount.SignedOut();
      }
      case "signing-in": {
        return AssistantAccount.SigningIn();
      }
      case "signed-in": {
        return AssistantAccount.SignedIn(account.email ?? undefined);
      }
    }
  });

const PHASES = {
  asking: AssistantPhase.Asking,
  idle: AssistantPhase.Idle,
  working: AssistantPhase.Working,
} as const;

const STATUSES = {
  done: AssistantStepStatus.Done,
  failed: AssistantStepStatus.Failed,
  running: AssistantStepStatus.Running,
} as const;

const FAILURES = {
  desk: AssistantFailureKind.Desk,
  key: AssistantFailureKind.Key,
  keyring: AssistantFailureKind.Keyring,
  "limit-reached": AssistantFailureKind.LimitReached,
  refused: AssistantFailureKind.Refused,
  "signed-out": AssistantFailureKind.SignedOut,
  sound: AssistantFailureKind.Sound,
  unreachable: AssistantFailureKind.Unreachable,
} as const;

const PROVIDERS = {
  claude: AssistantProvider.Claude,
  gemini: AssistantProvider.Gemini,
  openai: AssistantProvider.OpenAI,
  openrouter: AssistantProvider.OpenRouter,
} as const;

const ENTRY = z
  .discriminatedUnion("kind", [
    z.object({ kind: z.literal("you"), text: z.string() }),
    z.object({ kind: z.literal("said"), text: z.string() }),
    z.object({
      kind: z.literal("did"),
      status: z.enum(["running", "done", "failed"]),
      text: z.string(),
    }),
  ])
  .transform((entry): AssistantEntry => {
    switch (entry.kind) {
      case "you": {
        return AssistantEntry.You(entry.text);
      }
      case "said": {
        return AssistantEntry.Said(entry.text);
      }
      case "did": {
        return AssistantEntry.Did(entry.text, STATUSES[entry.status]);
      }
    }
  });

const CALL = z
  .discriminatedUnion("kind", [
    z.object({ kind: z.literal("connecting") }),
    z.object({ heard: z.string(), kind: z.literal("on") }),
  ])
  .transform((call): AssistantCall => {
    switch (call.kind) {
      case "connecting": {
        return AssistantCall.Connecting();
      }
      case "on": {
        return AssistantCall.On(call.heard);
      }
    }
  });

const ANSWERS = {
  [AssistantAnswer.No]: "no",
  [AssistantAnswer.Yes]: "yes",
  [AssistantAnswer.YesFromNowOn]: "yes-from-now-on",
};

/** What `State` answers. */
const STATE = z.object({
  account: ACCOUNT,
  ask: z
    .object({
      again: z
        .string()
        .nullable()
        .transform((again) => again ?? undefined),
      id: z.string(),
      what: z.string(),
      wrote: z.array(z.string()),
    })
    .nullable()
    .transform((ask) => ask ?? undefined),
  call: CALL.nullable().transform((call) => call ?? undefined),
  entries: z.array(ENTRY),
  failure: z
    .object({
      detail: z.string(),
      kind: z
        .enum([
          "desk",
          "key",
          "keyring",
          "limit-reached",
          "refused",
          "signed-out",
          "sound",
          "unreachable",
        ])
        .transform((kind) => FAILURES[kind]),
    })
    .nullable()
    .transform((failure) => failure ?? undefined),
  keys: z.array(
    z
      .enum(["openai", "claude", "gemini", "openrouter"])
      .transform((provider) => PROVIDERS[provider]),
  ),
  phase: z
    .enum(["idle", "working", "asking"])
    .transform((phase) => PHASES[phase]),
});
