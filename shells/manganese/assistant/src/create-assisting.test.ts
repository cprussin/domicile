import { describe, expect, it } from "bun:test";
import { Err, Ok } from "@cprussin/option-result";
import type { Speech } from "@domicile-desktop/manganese-dictation/programs";
import type {
  Assistant,
  AssistantRequest,
  AssistantState,
} from "@domicile-desktop/sdk/assistant";
import {
  AssistantAccount,
  AssistantAnswer,
  AssistantEntry,
  AssistantPhase,
} from "@domicile-desktop/sdk/assistant";
import { createAssisting } from "./create-assisting";
import { DeskWindowKind } from "./desk-window";
import { ListensUntil, Notice, Service, Talk } from "./state";

const MAIL = { id: "7", kind: DeskWindowKind.Browser, title: "Mail" };

const IDLE: AssistantState = {
  account: AssistantAccount.SignedIn(undefined),
  ask: undefined,
  entries: [],
  failure: undefined,
  phase: AssistantPhase.Idle,
};

/** The assistant over a service, a clock and a microphone the test plays. */
const played = ({ refuses = false }: { refuses?: boolean } = {}) => {
  const did: string[] = [];
  const asked: AssistantRequest[] = [];
  const at: {
    held: (() => void) | undefined;
    narrowed: boolean;
    passes: number;
    hear: ((speech: Speech) => void) | undefined;
    tell: ((state: AssistantState | undefined) => void) | undefined;
    fail: ((why: Error) => void) | undefined;
  } = {
    fail: undefined,
    hear: undefined,
    held: undefined,
    narrowed: false,
    passes: 0,
    tell: undefined,
  };
  const done = (what: string) => (): ReturnType<Assistant["stop"]> => {
    did.push(what);
    return Promise.resolve(Ok("done"));
  };
  const service: Assistant = {
    answer: (id, answer) => done(`${AssistantAnswer[answer]} to ${id}`)(),
    ask: (request) => {
      asked.push(request);
      return Promise.resolve(refuses ? Err("no") : Ok("done" as const));
    },
    cancelSignIn: done("cancel sign-in"),
    clear: done("clear"),
    signIn: () => Promise.resolve(refuses ? Err("no") : Ok("https://page")),
    signOut: done("sign out"),
    stop: done("stop"),
    watch: (listener) => {
      did.push("watch");
      at.tell = listener;
      return () => did.push("unwatch");
    },
  };
  const assisting = createAssisting({
    after: (_ms, run) => {
      at.held = run;
      return () => {
        at.held = undefined;
      };
    },
    downloadSpeech: () => did.push("download"),
    narrowing: {
      get: () => at.narrowed,
      set: (narrowed) => {
        at.narrowed = narrowed;
      },
    },
    newPass: () => {
      at.passes += 1;
      return `pass-${String(at.passes)}`;
    },
    openPage: (url) => did.push(`open ${url}`),
    record: (onSpeech) => {
      const { promise, reject } = Promise.withResolvers<void>();
      did.push("microphone on");
      at.fail = reject;
      at.hear = onSpeech;
      return {
        cancel: () => did.push("forget"),
        ended: promise,
        stop: () => did.push("microphone off"),
      };
    },
    report: () => did.push("reported"),
    service,
  });
  assisting.allow({ model: undefined, programs: true, sharesWindow: true });
  return {
    asked,
    assisting,
    did,
    fail: () => at.fail?.(new Error("no microphone")),
    hear: (speech: Speech) => at.hear?.(speech),
    /** The chord has been down long enough to talk. */
    hold: () => at.held?.(),
    tell: (state: AssistantState | undefined) => at.tell?.(state),
  };
};

/** Lets what the last call started settle. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

describe(createAssisting, () => {
  it("starts the service only once it is opened", () => {
    const { assisting, did, tell } = played();
    expect(did).toEqual([]);
    assisting.press(MAIL);
    assisting.release();
    expect(did).toEqual(["watch"]);
    tell(undefined);
    expect(assisting.state().service).toEqual(Service.Missing());
    assisting.end();
    expect(did).toEqual(["watch", "unwatch"]);
  });

  it("opens to type on a tap, and a second tap puts it away, words kept", () => {
    const { assisting, did, tell } = played();
    assisting.press(MAIL);
    tell(IDLE);
    assisting.release();
    expect(assisting.state()).toMatchObject({
      open: true,
      shares: true,
      typing: true,
      window: MAIL,
    });
    assisting.draft("Move the");
    assisting.press(MAIL);
    assisting.release();
    expect(assisting.state()).toMatchObject({
      draft: "Move the",
      open: false,
      typing: false,
    });
    expect(did).not.toContain("microphone on");
  });

  it("sends what was typed, with the window and what it may do", async () => {
    const { asked, assisting, tell } = played();
    assisting.press(MAIL);
    tell(IDLE);
    assisting.draft("  ");
    assisting.send();
    assisting.draft(" Move it ");
    assisting.send();
    expect(asked).toEqual([
      {
        model: undefined,
        pass: "pass-1",
        programs: true,
        text: "Move it",
        window: "7",
        withheld: [],
      },
    ]);
    expect(assisting.state()).toMatchObject({
      draft: "",
      sending: "Move it",
      typing: false,
    });
    // A state from before the service had it.
    tell(IDLE);
    expect(assisting.state().sending).toBe("Move it");
    tell({
      ...IDLE,
      entries: [AssistantEntry.You("Move it")],
      phase: AssistantPhase.Working,
    });
    expect(assisting.state().sending).toBeUndefined();
    await settled();
  });

  it("hides a window the user does not share", () => {
    const { asked, assisting } = played();
    assisting.press(MAIL);
    assisting.share(false);
    assisting.draft("Hi");
    assisting.send();
    expect(asked).toMatchObject([{ window: undefined, withheld: ["7"] }]);
  });

  it("gives the words back when they were not sent", async () => {
    const { assisting, did } = played({ refuses: true });
    assisting.press(MAIL);
    assisting.draft("Hi");
    assisting.send();
    await settled();
    expect(did).toContain("reported");
    expect(assisting.state()).toMatchObject({
      draft: "Hi",
      notice: Notice.NotSent(),
      sending: undefined,
    });
  });

  it("talks while the chord is held, and sends once it is let go", () => {
    const { asked, assisting, did, hear, hold, tell } = played();
    assisting.press(MAIL);
    tell(IDLE);
    hold();
    expect(assisting.state().talk).toEqual(Talk.Starting());
    hear({ kind: "listening" });
    hear({ kind: "level", level: 0.5 });
    expect(assisting.state().talk).toEqual(
      Talk.Listening(ListensUntil.Release, [0.5]),
    );
    assisting.release();
    expect(did.at(-1)).toBe("microphone off");
    hear({ kind: "transcribing" });
    expect(assisting.state().talk).toEqual(Talk.Writing());
    hear({ kind: "text", text: "Move it." });
    expect(assisting.state().talk).toEqual(Talk.Off());
    expect(asked).toMatchObject([{ text: "Move it." }]);
  });

  it("sends nothing when it heard nothing, and keeps what was typed", () => {
    const { asked, assisting, hear, tell } = played();
    assisting.press(MAIL);
    tell(IDLE);
    assisting.release();
    assisting.draft("Tell Dana");
    assisting.talk();
    hear({ kind: "text", text: " " });
    expect(asked).toEqual([]);
    expect(assisting.state().draft).toBe("Tell Dana");
    assisting.talk();
    hear({ kind: "text", text: "it works." });
    expect(asked).toMatchObject([{ text: "Tell Dana it works." }]);
  });

  it("does not listen to a user who is signed out", () => {
    const { assisting, did, hold, tell } = played();
    assisting.press(MAIL);
    tell({ ...IDLE, account: AssistantAccount.SignedOut() });
    hold();
    expect(did).not.toContain("microphone on");
  });

  it("drops what is being said on Escape, and then puts itself away", () => {
    const { asked, assisting, did, hear, hold, tell } = played();
    assisting.press(MAIL);
    tell(IDLE);
    hold();
    hear({ kind: "listening" });
    assisting.back();
    expect(did.at(-1)).toBe("forget");
    expect(assisting.state()).toMatchObject({ open: true, talk: Talk.Off() });
    // Said before the microphone went off, heard after.
    hear({ kind: "text", text: "Move it." });
    expect(asked).toEqual([]);
    assisting.back();
    expect(assisting.state().open).toBe(false);
  });

  it("says when it could not hear, and offers what talking needs", async () => {
    const { assisting, did, fail, hear, tell } = played();
    assisting.press(MAIL);
    tell(IDLE);
    assisting.release();
    assisting.talk();
    fail();
    await settled();
    expect(assisting.state()).toMatchObject({
      notice: Notice.NotHeard(),
      talk: Talk.Off(),
    });
    assisting.talk();
    hear({ bytes: 5, kind: "not_downloaded" });
    expect(assisting.state().notice).toEqual(Notice.SpeechNotDownloaded(5));
    assisting.downloadSpeech();
    expect(did.at(-1)).toBe("download");
    expect(assisting.state().open).toBe(false);
  });

  it("opens the sign-in page, and says when it can't", async () => {
    const works = played();
    works.assisting.signIn();
    await settled();
    expect(works.did).toEqual(["open https://page"]);
    const fails = played({ refuses: true });
    fails.assisting.signIn();
    await settled();
    expect(fails.assisting.state().notice).toEqual(Notice.NotSignedIn());
  });

  it("forgets the conversation once it is closed, but not when put away", () => {
    const { assisting, did, tell } = played();
    assisting.press(MAIL);
    tell(IDLE);
    assisting.leave();
    expect(did).not.toContain("clear");
    assisting.close();
    expect(did).toContain("clear");
  });

  it("passes on answers and stops", () => {
    const { assisting, did } = played();
    assisting.answer("3", AssistantAnswer.Yes);
    assisting.answer("4", AssistantAnswer.No);
    assisting.stop();
    expect(did).toEqual(["Yes to 3", "No to 4", "stop"]);
  });

  it("lets the assistant in once for each ask, on its word alone", () => {
    const { asked, assisting } = played();
    const send = (text: string) => {
      assisting.draft(text);
      assisting.send();
      return asked.at(-1)?.pass;
    };
    const asks = (id: number, pass: string | undefined) => ({
      body: { current: undefined, pass },
      id,
    });
    expect(assisting.vouches(asks(1, undefined))).toBe(false);
    const first = send("Move it");
    expect(assisting.vouches(asks(1, "another"))).toBe(false);
    expect(assisting.vouches(asks(1, undefined))).toBe(false);
    expect(assisting.vouches(asks(1, first))).toBe(true);
    // Asked for more before it came in, it may still come in.
    expect(send("And this")).toBe(first);
    assisting.letIn(asks(1, first));
    expect(assisting.vouches(asks(1, first))).toBe(true);
    // Stopped from the bar, it can't come back on the same ask.
    expect(assisting.vouches(asks(2, first))).toBe(false);
    const second = send("Now that");
    expect(second).not.toBe(first);
    expect(assisting.vouches(asks(3, second))).toBe(true);
    // The user changes what it reaches: theirs to answer.
    expect(
      assisting.vouches({
        body: { current: { kind: "desk" }, pass: second },
        id: 3,
      }),
    ).toBe(false);
    assisting.stop();
    expect(assisting.vouches(asks(3, second))).toBe(false);
  });

  it("asks before it comes in once the user narrowed it to some windows", () => {
    const { asked, assisting } = played();
    const send = () => {
      assisting.draft("Move it");
      assisting.send();
      return asked.at(-1)?.pass;
    };
    assisting.narrow(true);
    expect(send()).toBeUndefined();
    assisting.narrow(false);
    expect(send()).toBeDefined();
  });
});
