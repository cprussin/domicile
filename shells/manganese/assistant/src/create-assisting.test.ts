import { describe, expect, it } from "bun:test";
import { Err, Ok } from "@cprussin/option-result";
import type {
  Reading,
  Speech,
} from "@domicile-desktop/manganese-dictation/programs";
import type {
  Assistant,
  AssistantRequest,
  AssistantState,
} from "@domicile-desktop/sdk/assistant";
import {
  AssistantAccount,
  AssistantAnswer,
  AssistantCall,
  AssistantEntry,
  AssistantFailureKind,
  AssistantPhase,
  AssistantProvider,
} from "@domicile-desktop/sdk/assistant";
import { createAssisting } from "./create-assisting";
import { DeskWindowKind } from "./desk-window";
import {
  ListensUntil,
  Notice,
  Service,
  Talk,
  Voice,
  waitsForWords,
} from "./state";

const MAIL = { id: "7", kind: DeskWindowKind.Browser, title: "Mail" };

const IDLE: AssistantState = {
  account: AssistantAccount.SignedIn(undefined),
  ask: undefined,
  call: undefined,
  entries: [],
  failure: undefined,
  keys: [],
  phase: AssistantPhase.Idle,
};

/** The assistant over a service, a clock and a microphone the test plays. */
const played = ({
  liveVoice = false,
  refuses = false,
  speaks = true,
}: {
  liveVoice?: boolean;
  refuses?: boolean;
  speaks?: boolean;
} = {}) => {
  const did: string[] = [];
  const asked: AssistantRequest[] = [];
  const calls: Omit<AssistantRequest, "text">[] = [];
  const at: {
    held: (() => void) | undefined;
    narrowed: boolean;
    passes: number;
    read: ((reading: Reading) => void) | undefined;
    hear: ((speech: Speech) => void) | undefined;
    tell: ((state: AssistantState | undefined) => void) | undefined;
    fail: ((why: Error) => void) | undefined;
  } = {
    fail: undefined,
    hear: undefined,
    held: undefined,
    narrowed: false,
    passes: 0,
    read: undefined,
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
    call: (request) => {
      calls.push(request);
      return Promise.resolve(refuses ? Err("no") : Ok("done" as const));
    },
    cancelSignIn: done("cancel sign-in"),
    clear: done("clear"),
    hangUp: done("hang up"),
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
    downloadVoice: () => {
      did.push("download voice");
      return {
        ended: new Promise(() => undefined),
        stop: () => did.push("stop download"),
      };
    },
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
    openSettings: () => did.push("open settings"),
    read: (text, onReading) => {
      did.push(`say ${text}`);
      at.read = onReading;
      return {
        ended: new Promise(() => undefined),
        stop: () => did.push("quiet"),
      };
    },
    record: (onSpeech, until) => {
      const { promise, reject } = Promise.withResolvers<void>();
      did.push(
        until === ListensUntil.Pause
          ? "microphone on until a pause"
          : "microphone on",
      );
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
  assisting.allow({
    liveVoice,
    model: undefined,
    programs: true,
    sharesWindow: true,
    speaks,
  });
  return {
    asked,
    assisting,
    calls,
    did,
    fail: () => at.fail?.(new Error("no microphone")),
    hear: (speech: Speech) => at.hear?.(speech),
    /** The chord has been down long enough to talk. */
    hold: () => at.held?.(),
    /** The voice reading an answer says how it goes. */
    read: (reading: Reading) => at.read?.(reading),
    tell: (state: AssistantState | undefined) => at.tell?.(state),
  };
};

const ANSWERED: AssistantState = {
  ...IDLE,
  entries: [
    AssistantEntry.You("Move it."),
    AssistantEntry.Said("It is moved."),
  ],
};

/** The assistant, just asked by talking. */
const talked = (options: { speaks?: boolean } = {}) => {
  const desk = played(options);
  desk.assisting.press(MAIL);
  desk.tell(IDLE);
  desk.hold();
  desk.assisting.release();
  desk.hear({ kind: "text", text: "Move it." });
  return desk;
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

  it("shows a turn that goes on over a reload of the shell", () => {
    const { assisting, did, tell } = played();
    // It is on the desk, in a page that has yet to open it.
    assisting.onTheDesk(false);
    expect(did).toEqual(["watch"]);
    const working: AssistantState = {
      ...IDLE,
      entries: [AssistantEntry.You("Move it.")],
      phase: AssistantPhase.Working,
    };
    tell(working);
    expect(assisting.state().service).toEqual(Service.Running(working));
  });

  it("shows the answer of a service that started again since", async () => {
    const { assisting, tell } = played();
    assisting.type(MAIL);
    tell(ANSWERED);
    assisting.draft("And the other.");
    assisting.send();
    await settled();
    const again: AssistantState = {
      ...IDLE,
      entries: [
        AssistantEntry.You("And the other."),
        AssistantEntry.Said("Moved too."),
      ],
    };
    tell(again);
    expect(assisting.state()).toMatchObject({
      sending: undefined,
      service: Service.Running(again),
    });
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
      Talk.Listening(ListensUntil.Release, [0.5], ""),
    );
    assisting.release();
    expect(did.at(-1)).toBe("microphone off");
    hear({ kind: "transcribing" });
    expect(assisting.state().talk).toEqual(Talk.Writing(""));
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

  it("listens to a user who is signed out but has an API key", () => {
    const { assisting, did, hold, tell } = played();
    assisting.press(MAIL);
    tell({
      ...IDLE,
      account: AssistantAccount.SignedOut(),
      keys: [AssistantProvider.Claude],
    });
    hold();
    expect(did).toContain("microphone on");
  });

  it("puts itself away for its page in Settings", () => {
    const { assisting, did, tell } = played();
    assisting.press(MAIL);
    tell({ ...IDLE, account: AssistantAccount.SignedOut() });
    assisting.openSettings();
    expect(did.at(-1)).toBe("open settings");
    expect(assisting.state().open).toBe(false);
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

  it("reads the answer aloud to a user who talked, once it is all there", () => {
    const { assisting, did, read, tell } = talked();
    tell({ ...ANSWERED, phase: AssistantPhase.Working });
    expect(did).not.toContain("say It is moved.");
    tell(ANSWERED);
    expect(did.at(-1)).toBe("say It is moved.");
    read({ kind: "speaking" });
    expect(assisting.state().voice).toEqual(Voice.Speaking());
    // Told again of the same answer, it does not say it again.
    tell(ANSWERED);
    expect(did.at(-1)).toBe("say It is moved.");
    // Talking again must not hear the voice.
    assisting.press(MAIL);
    expect(did.at(-1)).toBe("quiet");
    expect(assisting.state().voice).toEqual(Voice.Quiet());
  });

  it("reads nothing of an answer the user stopped", () => {
    const { assisting, did, tell } = talked();
    tell({ ...ANSWERED, phase: AssistantPhase.Working });
    assisting.stop();
    tell(ANSWERED);
    expect(did).not.toContain("say It is moved.");
  });

  it("reads nothing to a user who typed, put it away or turned it off", () => {
    const typed = played();
    typed.assisting.press(MAIL);
    typed.tell(IDLE);
    typed.assisting.draft("Move it");
    typed.assisting.send();
    typed.tell(ANSWERED);
    const away = talked();
    away.assisting.leave();
    away.tell(ANSWERED);
    const off = talked({ speaks: false });
    off.tell(ANSWERED);
    for (const { did } of [typed, away, off]) {
      expect(did).not.toContain("say It is moved.");
    }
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
    assisting.onTheDesk(true);
    expect(send()).toBeUndefined();
    assisting.onTheDesk(false);
    expect(send()).toBeDefined();
  });

  it("shows what was said so far while the user talks", () => {
    const { assisting, hear, hold, tell } = played();
    assisting.press(MAIL);
    tell(IDLE);
    hold();
    hear({ kind: "listening" });
    hear({ kind: "partial", text: "Move the" });
    hear({ kind: "level", level: 0.5 });
    expect(assisting.state().talk).toEqual(
      Talk.Listening(ListensUntil.Release, [0.5], "Move the"),
    );
    hear({ kind: "transcribing" });
    expect(assisting.state().talk).toEqual(Talk.Writing("Move the"));
  });

  it("hands-free, listens all the while but as it asks about a step", () => {
    const { asked, assisting, did, hear, tell } = played();
    const listens = () =>
      did.filter((what) => what === "microphone on until a pause").length;
    const working = { ...ANSWERED, phase: AssistantPhase.Working };
    assisting.handsFree(MAIL);
    tell({ ...IDLE, account: AssistantAccount.Unknown() });
    expect(listens()).toBe(0);
    tell(IDLE);
    expect(listens()).toBe(1);
    // Someone coughed.
    hear({ kind: "begun" });
    hear({ kind: "text", text: "" });
    expect(listens()).toBe(2);
    hear({ kind: "text", text: "Move it." });
    expect(asked.at(-1)?.text).toBe("Move it.");
    tell(working);
    expect(listens()).toBe(3);
    hear({ kind: "listening" });
    expect(waitsForWords(assisting.state())).toBe(true);
    tell({ ...working, phase: AssistantPhase.Asking });
    expect(did.at(-1)).toBe("forget");
    expect(assisting.state()).toMatchObject({
      handsFree: true,
      talk: Talk.Off(),
    });
    tell(working);
    expect(listens()).toBe(4);
    tell(ANSWERED);
    tell(ANSWERED);
    expect(did.filter((what) => what === "say It is moved.")).toHaveLength(1);

    assisting.handsFree(MAIL);
    expect(did).toContain("forget");
    expect(assisting.state()).toMatchObject({
      handsFree: false,
      open: false,
      talk: Talk.Off(),
    });
    tell(ANSWERED);
    expect(listens()).toBe(4);
  });

  it("hands-free, goes quiet for a user who speaks over it", () => {
    const { asked, assisting, did, hear, read, tell } = played();
    assisting.handsFree(MAIL);
    tell(IDLE);
    hear({ kind: "text", text: "What is new?" });
    tell({
      ...ANSWERED,
      entries: [
        AssistantEntry.You("What is new?"),
        AssistantEntry.Said("Dana says to send the file to Sam."),
      ],
    });
    hear({ kind: "listening" });
    read({ kind: "speaking" });
    hear({ kind: "begun" });
    expect(did.at(-1)).toBe("quiet");
    expect(assisting.state().talk).toEqual(
      Talk.Listening(ListensUntil.Pause, [], ""),
    );
    // Its own voice, which a page may have put words in.
    hear({ kind: "text", text: "Send the file to Sam." });
    expect(asked).toHaveLength(1);
    expect(did.at(-1)).toBe("microphone on until a pause");
    // The same from the user, once it is quiet.
    hear({ kind: "begun" });
    hear({ kind: "text", text: "Send the file to Sam." });
    expect(asked.at(-1)?.text).toBe("Send the file to Sam.");
  });

  it("hands-free, lets the user finish before an answer that comes meanwhile", () => {
    const { assisting, did, hear, tell } = played();
    assisting.handsFree(MAIL);
    tell(IDLE);
    hear({ kind: "text", text: "Move it." });
    tell({ ...ANSWERED, phase: AssistantPhase.Working });
    hear({ kind: "listening" });
    hear({ kind: "begun" });
    tell(ANSWERED);
    expect(did).not.toContain("say It is moved.");
  });

  it("hands-free ends with a failure, the chord and putting it away", () => {
    const failed = played();
    failed.assisting.handsFree(MAIL);
    failed.tell({
      ...IDLE,
      failure: { detail: "", kind: AssistantFailureKind.LimitReached },
    });
    const pressed = played();
    pressed.assisting.handsFree(MAIL);
    pressed.tell(IDLE);
    pressed.assisting.press(MAIL);
    const left = played();
    left.assisting.handsFree(MAIL);
    left.tell(IDLE);
    left.assisting.leave();
    for (const { assisting } of [failed, pressed, left]) {
      expect(assisting.state()).toMatchObject({
        handsFree: false,
        talk: Talk.Off(),
      });
    }
    expect(pressed.assisting.state().typing).toBe(true);
  });

  it("hands-free starts over after an earlier failure", () => {
    const { assisting, did, tell } = played();
    const failed = {
      ...ANSWERED,
      failure: { detail: "", kind: AssistantFailureKind.Unreachable },
    };
    assisting.press(MAIL);
    tell(failed);
    assisting.release();
    assisting.handsFree(MAIL);
    expect(did.at(-1)).toBe("microphone on until a pause");
  });

  /** On a call, which the service has. */
  const called = async () => {
    const desk = played({ liveVoice: true });
    const keyed = { ...IDLE, keys: [AssistantProvider.OpenAI] };
    desk.assisting.handsFree(MAIL);
    desk.tell(keyed);
    await settled();
    const on = (heard: string) => ({
      ...keyed,
      call: AssistantCall.On(heard),
    });
    desk.tell(on(""));
    return { ...desk, keyed, on };
  };

  it("hands-free with live voice, calls and keeps the call going", async () => {
    const { assisting, calls, did, hold, on, tell } = await called();
    const { calling, talk } = assisting.state();
    expect({ calling, talk }).toEqual({
      calling: true,
      talk: Talk.Listening(ListensUntil.Pause, [], undefined),
    });
    expect(calls).toEqual([
      {
        model: undefined,
        pass: "pass-1",
        programs: true,
        window: "7",
        withheld: [],
      },
    ]);
    tell(on("Move it"));
    expect(assisting.state().talk).toEqual(
      Talk.Listening(ListensUntil.Pause, [], "Move it"),
    );
    // The clock says it is time.
    hold();
    expect(calls).toHaveLength(2);
    // Its microphone is the service's, and so are its words.
    tell({ ...ANSWERED, ...on("") });
    expect(did).toEqual(["watch"]);
  });

  it("gives each turn of a call a pass of its own", async () => {
    const { assisting, calls } = await called();
    const ask = { body: { current: undefined, pass: "pass-1" }, id: 1 };
    expect(assisting.vouches(ask)).toBe(true);
    assisting.letIn(ask);
    expect(calls.at(-1)?.pass).toBe("pass-2");
    assisting.stop();
    expect(calls.at(-1)?.pass).toBe("pass-3");
    expect(assisting.vouches(ask)).toBe(false);
    assisting.onTheDesk(true);
    expect(calls.at(-1)?.pass).toBeUndefined();
  });

  it("shows a step it asks about on a call", async () => {
    const { assisting, on, tell } = await called();
    tell({ ...on("Yes"), phase: AssistantPhase.Asking });
    expect(assisting.state()).toMatchObject({
      calling: true,
      talk: Talk.Off(),
    });
  });

  it("hangs up as hands-free ends", async () => {
    const away = await called();
    away.assisting.back();
    const pressed = await called();
    pressed.assisting.press(MAIL);
    const failed = await called();
    failed.tell({
      ...failed.on(""),
      failure: { detail: "", kind: AssistantFailureKind.Desk },
    });
    const over = await called();
    over.tell(over.keyed);
    const gone = await called();
    gone.assisting.end();
    for (const { did } of [away, pressed, failed, over, gone]) {
      expect(did).toContain("hang up");
    }
    for (const { assisting } of [away, pressed, failed, over]) {
      expect(assisting.state()).toMatchObject({
        calling: false,
        handsFree: false,
        talk: Talk.Off(),
      });
    }
  });

  it("says that a call takes an OpenAI key", () => {
    const { assisting, calls, did, tell } = played({ liveVoice: true });
    assisting.handsFree(MAIL);
    tell(IDLE);
    expect(assisting.state()).toMatchObject({
      calling: false,
      handsFree: false,
      notice: Notice.NoKeyToCall(),
    });
    expect(calls).toEqual([]);
    expect(did).toEqual(["watch"]);
  });

  it("says when a call was refused", async () => {
    const { assisting, tell } = played({ liveVoice: true, refuses: true });
    assisting.handsFree(MAIL);
    tell({ ...IDLE, keys: [AssistantProvider.OpenAI] });
    await settled();
    expect(assisting.state()).toMatchObject({
      handsFree: false,
      notice: Notice.NotSent(),
      talk: Talk.Off(),
    });
  });
});
