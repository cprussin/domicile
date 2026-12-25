// The assistant's card: what the user types or says goes to the
// `domicile-assistant` service, and what the service does comes back.

import type {
  Speech,
  SpeechRecording,
} from "@domicile-desktop/manganese-dictation/programs";
import type {
  Assistant,
  AssistantAnswer,
  AssistantCall,
  AssistantRequest,
  AssistantState,
} from "@domicile-desktop/sdk/assistant";
import {
  AssistantAccountKind,
  AssistantCallKind,
  AssistantEntryKind,
  AssistantPhase,
  AssistantProvider,
} from "@domicile-desktop/sdk/assistant";
import type { AgentBody } from "@domicile-desktop/sdk/portal";
import { busy, lastAnswer } from "./card";
import type { SpeakingParts } from "./create-speaking";
import { createSpeaking } from "./create-speaking";
import type { DeskWindow } from "./desk-window";
import { repeats } from "./repeats";
import type { AssistingState } from "./state";
import {
  canAsk,
  hasModel,
  LEVELS_KEPT,
  ListensUntil,
  Notice,
  Service,
  ServiceKind,
  Talk,
  TalkKind,
  Voice,
  VoiceKind,
  waitsForWords,
} from "./state";

/** How long the chord is held before it talks rather than types. */
export const HOLD_MS = 250;

/** How often a call is kept going. */
export const KEEP_CALL_MS = 10_000;

/** What the user lets the assistant do, from the shell's options. */
export type AssistantSettings = {
  /** What it thinks with, or the assistant's own pick. */
  readonly model: string | undefined;
  /** Whether it may run programs, use files and run code in pages. */
  readonly programs: boolean;
  /** Whether it is told of the window the user is in, unless they say no. */
  readonly sharesWindow: boolean;
  /** Whether it reads its answers aloud to a user who talked to it. */
  readonly speaks: boolean;
  /** Whether hands-free calls a voice model, which sends the voice to OpenAI. */
  readonly liveVoice: boolean;
};

/** What the card runs on. */
export type AssistingParts = Pick<SpeakingParts, "read"> & {
  service: Assistant;
  /** A new id nothing can guess, for {@link Assisting.vouches}. */
  newPass: () => string;
  /** Whether the user narrowed it to some windows, kept over reloads. */
  narrowing: {
    readonly get: () => boolean;
    readonly set: (narrowed: boolean) => void;
  };
  record: (
    onSpeech: (speech: Speech) => void,
    until: ListensUntil,
  ) => SpeechRecording;
  /** Offers the speech model's download. */
  downloadSpeech: () => void;
  downloadVoice: SpeakingParts["download"];
  openPage: (url: string) => void;
  /** Opens the assistant's page in Settings. */
  openSettings: () => void;
  /** Runs `run` in `ms`, unless what it answers is called first. */
  after: (ms: number, run: () => void) => () => void;
  /** Says why something failed, where the user is told only that it did. */
  report: (why: unknown) => void;
};

export type Assisting = {
  state: () => AssistingState;
  subscribe: (onChange: () => void) => () => void;
  /** The chord went down, in `window`. */
  press: (window: DeskWindow | undefined) => void;
  /** The chord came up. */
  release: () => void;
  /** Takes the user's settings, for the next ask. */
  allow: (settings: AssistantSettings) => void;
  draft: (text: string) => void;
  /** Sends the draft. */
  send: () => void;
  share: (shares: boolean) => void;
  /** Gives the card the keyboard, in `window`. */
  type: (window: DeskWindow | undefined) => void;
  /** Turns the microphone on, until {@link Assisting.finishTalking}. */
  talk: () => void;
  finishTalking: () => void;
  /** Starts talking hands-free in `window`, or ends it. */
  handsFree: (window: DeskWindow | undefined) => void;
  /** Escape: drops what is being said, or else puts the card away. */
  back: () => void;
  /** Drops what is being said, and puts the card away. */
  leave: () => void;
  /** Puts the card away and forgets the conversation. */
  close: () => void;
  /** Answers the step it asks about as `id`. */
  answer: (id: string, answer: AssistantAnswer) => void;
  stop: () => void;
  signIn: () => void;
  /** Puts the card away for its page in Settings. */
  openSettings: () => void;
  cancelSignIn: () => void;
  downloadSpeech: () => void;
  /** Stops reading its answer aloud. */
  hush: () => void;
  downloadVoice: () => void;
  stopVoiceDownload: () => void;
  /**
   * Whether the agent asking as `request` is the assistant, doing what the user
   * just asked of it here, with the full control they gave it by signing in or
   * adding a key.
   */
  vouches: (request: AgentAsk) => boolean;
  /** The agent that asked as `request` was let in on that word. */
  letIn: (request: AgentAsk) => void;
  /**
   * The assistant is on the desk, `narrowed` to some windows or not, as the
   * user set from the bar or a dialog.
   */
  onTheDesk: (narrowed: boolean) => void;
  /** Ends the card's hold on the microphone and the service. */
  end: () => void;
};

/** An agent's ask to use the desk. */
export type AgentAsk = {
  readonly id: number;
  readonly body: Pick<AgentBody, "current" | "pass">;
};

/** The chord while it is down. */
type Press = {
  /** Whether the card had the keyboard already, so a tap puts it away. */
  typing: boolean;
  forgetHold: () => void;
};

/** A call to a voice model. */
type Call = {
  /** Stops it being kept going. */
  readonly forgetKeep: () => void;
  /** Whether the service said that it is on. */
  heard: boolean;
  /** Whether the service has it. */
  placed: boolean;
};

/** What was asked last. */
type Sent = {
  readonly text: string;
  /** How many asks the service had before it. */
  readonly after: number;
  /** Whether the service answered that it has it. */
  taken: boolean;
};

/** What the shell knows the assistant by. */
type Pass = {
  readonly value: string;
  /** The ask it let in: it lets in no other. */
  readonly usedBy: number | undefined;
};

export const createAssisting = ({
  after,
  downloadSpeech,
  downloadVoice,
  narrowing,
  newPass,
  openPage,
  openSettings,
  read,
  record,
  report,
  service,
}: AssistingParts): Assisting => {
  const listeners = new Set<() => void>();
  const at: {
    call: Call | undefined;
    /** Goes with the next ask, or went with the last. */
    pass: Pass | undefined;
    press: Press | undefined;
    recording: SpeechRecording | undefined;
    /** How many asks a failure from before hands-free began came after. */
    failedAfter: number | undefined;
    sent: Sent | undefined;
    /** The answer it read aloud last. */
    aloud: string;
    /** The one the user began to speak over, if any. */
    spokenOver: string | undefined;
    settings: AssistantSettings;
    /** Whether its answer to the last ask is to be read aloud. */
    speaks: boolean;
    state: AssistingState;
    unwatch: (() => void) | undefined;
  } = {
    aloud: "",
    call: undefined,
    failedAfter: undefined,
    pass: undefined,
    press: undefined,
    recording: undefined,
    sent: undefined,
    settings: {
      liveVoice: false,
      model: undefined,
      programs: false,
      sharesWindow: false,
      speaks: false,
    },
    speaks: false,
    spokenOver: undefined,
    state: {
      calling: false,
      draft: "",
      handsFree: false,
      notice: undefined,
      open: false,
      sending: undefined,
      service: Service.Starting(),
      shares: false,
      talk: Talk.Off(),
      typing: false,
      voice: Voice.Quiet(),
      window: undefined,
    },
    unwatch: undefined,
  };

  const enter = (change: Partial<AssistingState>) => {
    at.state = { ...at.state, ...change };
    for (const onChange of listeners) {
      onChange();
    }
  };

  const speaking = createSpeaking({
    download: downloadVoice,
    onVoice: (voice) => {
      enter({ voice });
    },
    read,
    report,
  });

  /** Goes quiet, and leaves the answer under way unread. */
  const hush = () => {
    at.speaks = false;
    speaking.hush();
  };

  /** Reads the answer aloud once it is all there, if the user talked. */
  const speak = (told: AssistantState) => {
    if (at.speaks && at.state.sending === undefined && !busy(told)) {
      at.speaks = false;
      const answer = lastAnswer(told.entries) ?? "";
      const { talk } = at.state;
      // Unless the user has begun to say something else.
      if (
        told.failure === undefined &&
        answer !== "" &&
        (talk.kind === TalkKind.Off || waitsForWords(at.state))
      ) {
        at.aloud = answer;
        speaking.say(answer);
      }
    }
  };

  /** The first look at the service starts it, so nothing does before a press. */
  const watch = () => {
    at.unwatch ??= service.watch((told) => {
      enter({
        sending:
          told !== undefined && at.sent !== undefined && has(told, at.sent)
            ? undefined
            : at.state.sending,
        service: told === undefined ? Service.Missing() : Service.Running(told),
      });
      if (told !== undefined) {
        speak(told);
        follow(told);
        if (told.phase === AssistantPhase.Asking && waitsForWords(at.state)) {
          // What someone in the room says must not answer.
          at.recording?.cancel();
          endTalk(undefined);
        }
        listenAgain();
      }
    });
  };

  /** Tells the service, which refuses only what no longer applies. */
  const tell = (telling: ReturnType<Assistant["stop"]>) => {
    telling.then((told) => {
      told.match({ Err: report, Ok: () => undefined });
    }, report);
  };

  const type = (window: DeskWindow | undefined) => {
    watch();
    enter({
      notice: undefined,
      open: true,
      shares: at.settings.sharesWindow,
      typing: true,
      window,
    });
  };

  /**
   * What lets the assistant in for the user's next ask. One not used yet goes
   * again, as the turn it went with may still come in on it.
   */
  const passFor = (): string | undefined => {
    if (narrowing.get()) {
      at.pass = undefined;
    } else if (at.pass === undefined || at.pass.usedBy !== undefined) {
      at.pass = { usedBy: undefined, value: newPass() };
    }
    return at.pass?.value;
  };

  /** What goes with each thing the user asks for. */
  const allowed = (): Omit<AssistantRequest, "text"> => {
    const { shares, window } = at.state;
    return {
      model: at.settings.model,
      pass: passFor(),
      programs: at.settings.programs,
      window: shares ? window?.id : undefined,
      withheld: shares || window === undefined ? [] : [window.id],
    };
  };

  /** Calls, or keeps the call under way going, with the user's latest word. */
  const keepCall = () => {
    at.call?.forgetKeep();
    const call: Call = {
      forgetKeep: after(KEEP_CALL_MS, keepCall),
      heard: at.call?.heard ?? false,
      placed: at.call?.placed ?? false,
    };
    at.call = call;
    const refused = (why: unknown) => {
      report(why);
      if (at.call === call) {
        hangUp();
        enter({
          handsFree: false,
          notice: Notice.NotSent(),
          talk: Talk.Off(),
        });
      }
    };
    service.call(allowed()).then((called) => {
      called.match({
        Err: refused,
        Ok: () => {
          call.placed = true;
        },
      });
    }, refused);
  };

  const hangUp = () => {
    if (at.call !== undefined) {
      at.call.forgetKeep();
      at.call = undefined;
      enter({ calling: false, talk: Talk.Off() });
      tell(service.hangUp());
    }
  };

  /**
   * Shows how the call goes, and ends it with what it was for: one that is
   * over, or a turn that failed, as the user may have kept it off the desk.
   */
  const follow = ({ call, failure, phase }: AssistantState) => {
    if (at.call !== undefined) {
      const { heard, placed } = at.call;
      if (
        // One from before the call does not count.
        (placed && failure !== undefined) ||
        (heard && call === undefined)
      ) {
        hangUp();
        enter({ handsFree: false });
      } else if (call !== undefined) {
        at.call.heard = true;
        enter({
          talk: phase === AssistantPhase.Asking ? Talk.Off() : talkOf(call),
        });
      }
    }
  };

  /** Asks for `text`, which the user said when it is `spoken`. */
  const send = (text: string, spoken: boolean) => {
    const asked = text.trim();
    if (asked !== "") {
      hush();
      at.speaks = spoken && at.settings.speaks;
      const { service: serving } = at.state;
      const sent: Sent = {
        after: serving.kind === ServiceKind.Running ? asksOf(serving.state) : 0,
        taken: false,
        text: asked,
      };
      at.sent = sent;
      enter({
        draft: "",
        notice: undefined,
        sending: asked,
        talk: Talk.Off(),
        typing: false,
      });
      const refused = (why: unknown) => {
        report(why);
        at.speaks = false;
        enter({
          draft: asked,
          handsFree: false,
          notice: Notice.NotSent(),
          open: true,
          sending: undefined,
        });
      };
      service.ask({ ...allowed(), text: asked }).then((told) => {
        told.match({
          Err: refused,
          Ok: () => {
            sent.taken = true;
          },
        });
      }, refused);
    }
  };

  const listen = (until: ListensUntil) => {
    const { service: serving, talk } = at.state;
    if (talk.kind === TalkKind.Off && canAsk(serving)) {
      // Or it would hear itself. Hands-free tells the two apart.
      if (until !== ListensUntil.Pause) {
        hush();
      }
      at.spokenOver = undefined;
      const recording = record((speech) => {
        if (at.recording === recording) {
          hear(speech, until);
        }
      }, until);
      at.recording = recording;
      enter({ notice: undefined, talk: Talk.Starting() });
      recording.ended.catch((why: unknown) => {
        report(why);
        if (at.recording === recording) {
          enter({ handsFree: false });
          endTalk(Notice.NotHeard());
        }
      });
    }
  };

  /**
   * Hands-free, listens for more: while it works and while it speaks, too, but
   * not while it asks about a step. A turn that failed ends it: asking again
   * would fail again.
   */
  const listenAgain = () => {
    const { handsFree, sending, service: serving, talk } = at.state;
    if (
      handsFree &&
      at.call === undefined &&
      sending === undefined &&
      talk.kind === TalkKind.Off &&
      serving.kind === ServiceKind.Running &&
      serving.state.phase !== AssistantPhase.Asking
    ) {
      const { account, failure } = serving.state;
      if (
        (failure !== undefined && asksOf(serving.state) !== at.failedAfter) ||
        (account.kind === AssistantAccountKind.SignedOut &&
          !hasModel(serving.state))
      ) {
        enter({ handsFree: false });
      } else if (at.state.calling) {
        startCall(serving.state);
      } else {
        // Only once signed in, which it may not know yet.
        listen(ListensUntil.Pause);
      }
    }
  };

  /** Calls once `serving` says that the user has the key it takes. */
  const startCall = (serving: AssistantState) => {
    if (serving.keys.includes(AssistantProvider.OpenAI)) {
      hush();
      enter({ notice: undefined, talk: Talk.Starting() });
      keepCall();
    } else if (hasModel(serving)) {
      enter({
        calling: false,
        handsFree: false,
        notice: Notice.NoKeyToCall(),
        typing: true,
      });
    }
  };

  /** Ends the talk, back to the text box. */
  const endTalk = (notice: Notice | undefined) => {
    at.recording = undefined;
    enter({ notice, talk: Talk.Off() });
  };

  const hear = (speech: Speech, until: ListensUntil) => {
    switch (speech.kind) {
      case "not_downloaded": {
        enter({ handsFree: false });
        endTalk(Notice.SpeechNotDownloaded(speech.bytes));
        break;
      }
      case "listening": {
        const words = until === ListensUntil.Pause ? undefined : "";
        enter({ talk: Talk.Listening(until, [], words) });
        break;
      }
      case "begun": {
        const { talk, voice } = at.state;
        at.spokenOver =
          voice.kind === VoiceKind.Speaking ? at.aloud : undefined;
        speaking.hush();
        if (talk.kind === TalkKind.Listening) {
          enter({ talk: Talk.Listening(until, talk.levels, "") });
        }
        break;
      }
      case "level": {
        const { talk } = at.state;
        if (talk.kind === TalkKind.Listening) {
          enter({
            talk: Talk.Listening(
              until,
              [...talk.levels, speech.level].slice(-LEVELS_KEPT),
              talk.words,
            ),
          });
        }
        break;
      }
      case "partial": {
        const { talk } = at.state;
        if (talk.kind === TalkKind.Listening) {
          enter({ talk: Talk.Listening(until, talk.levels, speech.text) });
        }
        break;
      }
      case "transcribing": {
        const { talk } = at.state;
        enter({
          talk: Talk.Writing(
            talk.kind === TalkKind.Listening ? (talk.words ?? "") : "",
          ),
        });
        break;
      }
      case "text": {
        endTalk(undefined);
        if (
          speech.text.trim() === "" ||
          (at.spokenOver !== undefined && repeats(at.spokenOver, speech.text))
        ) {
          listenAgain();
        } else {
          // After what was typed before the user talked.
          send(`${at.state.draft} ${speech.text}`, true);
        }
        break;
      }
    }
  };

  const drop = () => {
    hangUp();
    enter({ calling: false, handsFree: false });
    at.recording?.cancel();
    endTalk(undefined);
  };

  const putAway = () => {
    hush();
    hangUp();
    enter({
      calling: false,
      handsFree: false,
      notice: undefined,
      open: false,
      typing: false,
    });
  };

  const leave = () => {
    at.press?.forgetHold();
    if (at.recording !== undefined) {
      drop();
    }
    putAway();
  };

  return {
    allow: (settings) => {
      at.settings = settings;
    },
    answer: (id, answer) => {
      enter({ typing: false });
      tell(service.answer(id, answer));
    },
    back: () => {
      if (at.recording === undefined || at.state.handsFree) {
        leave();
      } else {
        at.press?.forgetHold();
        drop();
      }
    },
    cancelSignIn: () => {
      tell(service.cancelSignIn());
    },
    close: () => {
      putAway();
      tell(service.clear());
    },
    downloadSpeech: () => {
      putAway();
      downloadSpeech();
    },
    downloadVoice: speaking.download,
    draft: (draft) => {
      enter({ draft });
    },
    end: () => {
      at.press?.forgetHold();
      speaking.end();
      hangUp();
      at.recording?.cancel();
      at.recording = undefined;
      at.unwatch?.();
      at.unwatch = undefined;
    },
    finishTalking: () => {
      at.recording?.stop();
    },
    handsFree: (window) => {
      if (at.state.handsFree) {
        leave();
      } else {
        type(window);
        const { service: serving } = at.state;
        at.failedAfter =
          serving.kind === ServiceKind.Running &&
          serving.state.failure !== undefined
            ? asksOf(serving.state)
            : undefined;
        enter({
          calling: at.settings.liveVoice,
          handsFree: true,
          typing: false,
        });
        // Or once the service has said who is signed in.
        listenAgain();
      }
    },
    hush,
    leave,
    letIn: ({ id, body: { pass } }) => {
      if (pass !== undefined) {
        at.pass = { usedBy: id, value: pass };
        if (at.call !== undefined) {
          // Its next turn needs a pass of its own.
          keepCall();
        }
      }
    },
    onTheDesk: (narrowed) => {
      // A page that loaded since the user asked has yet to look.
      watch();
      narrowing.set(narrowed);
      if (at.call !== undefined) {
        keepCall();
      }
    },
    openSettings: () => {
      putAway();
      openSettings();
    },
    press: (window) => {
      if (at.press === undefined) {
        if (at.state.handsFree) {
          drop();
        }
        hush();
        const { typing } = at.state;
        at.press = {
          forgetHold: after(HOLD_MS, () => {
            listen(ListensUntil.Release);
          }),
          typing,
        };
        if (!typing) {
          type(window);
        }
      }
    },
    release: () => {
      const { press, recording } = at;
      if (press !== undefined) {
        at.press = undefined;
        press.forgetHold();
        if (recording !== undefined) {
          recording.stop();
        } else if (press.typing) {
          putAway();
        }
      }
    },
    send: () => {
      send(at.state.draft, false);
    },
    share: (shares) => {
      enter({ shares });
      if (at.call !== undefined) {
        keepCall();
      }
    },
    signIn: () => {
      const failed = (why: unknown) => {
        report(why);
        enter({ notice: Notice.NotSignedIn() });
      };
      enter({ notice: undefined, typing: false });
      service.signIn().then((page) => {
        page.match({ Err: failed, Ok: openPage });
      }, failed);
    },
    state: () => at.state,
    stop: () => {
      hush();
      at.pass = undefined;
      tell(service.stop());
      if (at.call !== undefined) {
        keepCall();
      }
    },
    stopVoiceDownload: speaking.stopDownload,
    subscribe: (onChange) => {
      listeners.add(onChange);
      return () => {
        listeners.delete(onChange);
      };
    },
    talk: () => {
      listen(ListensUntil.Press);
    },
    type,
    vouches: ({ body: { current, pass }, id }) =>
      current === undefined &&
      pass !== undefined &&
      at.pass?.value === pass &&
      (at.pass.usedBy === undefined || at.pass.usedBy === id),
  };
};

const talkOf = (call: AssistantCall): Talk => {
  switch (call.kind) {
    case AssistantCallKind.Connecting: {
      return Talk.Starting();
    }
    case AssistantCallKind.On: {
      return Talk.Listening(
        ListensUntil.Pause,
        [],
        call.heard === "" ? undefined : call.heard,
      );
    }
  }
};

const asksOf = ({ entries }: AssistantState): number =>
  entries.filter(({ kind }) => kind === AssistantEntryKind.You).length;

/**
 * Whether `told` has what was `sent`: one ask more than before it. A service
 * that started again since has forgotten those, so its last ask says so.
 */
const has = (told: AssistantState, { after, taken, text }: Sent): boolean =>
  asksOf(told) > after ||
  (taken &&
    told.entries.findLast(({ kind }) => kind === AssistantEntryKind.You)
      ?.text === text);
