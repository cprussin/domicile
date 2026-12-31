// Dictation while a chord is held: its press turns the microphone on, its
// release turns it off, and what was said goes into the window that had the
// keyboard at the press, if that window still has it.

import type { Tidier } from "./create-tidier";
import type {
  ModelDownload,
  Progress,
  Speech,
  SpeechRecording,
} from "./programs";
import {
  DictationState,
  DictationStateKind,
  KeptBecause,
  LEVELS_KEPT,
} from "./state";
import type { Typing } from "./typing";

/** What dictation runs on. */
export type DictationParts = {
  record: (onSpeech: (speech: Speech) => void) => SpeechRecording;
  download: (onProgress: (progress: Progress) => void) => ModelDownload;
  /** Whether words show before they are typed. */
  showsWords: () => boolean;
  startTyping: () => Typing;
  /** `onChange` is called when the words so far read another way. */
  startTidying: (onChange: () => void) => Tidier;
  now: () => number;
  /** Says why something failed, where the user is told only that it did. */
  report: (why: unknown) => void;
};

export type Dictation = {
  state: () => DictationState;
  subscribe: (onChange: () => void) => () => void;
  /** The chord went down. */
  press: () => void;
  /** The chord came up. */
  release: () => void;
  /**
   * Drops the dictation under way: nothing is typed. Words a card kept before
   * it are back.
   */
  cancel: () => void;
  /** Tells it which window has the keyboard, if any. */
  focus: (window: string | undefined) => void;
  /** Starts the download the first press offered, or goes on with it. */
  download: () => void;
  /** Stops the download, keeping what is here for the next. */
  stopDownload: () => void;
  /** Closes the card that is up. A download goes on; a press shows it again. */
  dismiss: () => void;
};

/** A dictation from its press until its text is typed. */
type Session = {
  /** The window that had the keyboard at the press. */
  into: string | undefined;
  /** The words a card was keeping at the press, held nowhere else. */
  kept: DictationState | undefined;
  recording: SpeechRecording;
  tidier: Tidier;
  typing: Typing;
};

/** A download, and how it shows: closed cards stay closed until a press. */
type Downloading = {
  running: ModelDownload;
  hidden: boolean;
  progress: DictationState | undefined;
};

export const createDictation = ({
  download,
  now,
  record,
  report,
  showsWords,
  startTidying,
  startTyping,
}: DictationParts): Dictation => {
  const listeners = new Set<() => void>();
  const at: {
    downloading: Downloading | undefined;
    focused: string | undefined;
    /** Whether the model that tidies was offered: once is enough. */
    offered: boolean;
    /** What was said so far in the session. */
    said: string;
    session: Session | undefined;
    /** The newest words shown. */
    shown: string;
    state: DictationState;
    /** The window the last dictation went into. */
    typedInto: string | undefined;
    /** Those of the words so far that show in no window. */
    unshown: string;
  } = {
    downloading: undefined,
    focused: undefined,
    offered: false,
    said: "",
    session: undefined,
    shown: "",
    state: DictationState.Idle(),
    typedInto: undefined,
    unshown: "",
  };

  const enter = (state: DictationState) => {
    at.state = state;
    for (const onChange of listeners) {
      onChange();
    }
  };

  /** Ends `session`, leaving `state`; one that already ended changes nothing. */
  const finish = (session: Session, state: DictationState) => {
    if (at.session === session) {
      at.session = undefined;
      session.typing.end();
      session.tidier.end();
      enter(state);
    }
  };

  /** Ends `session` with nothing said: back to the words kept, or `state`. */
  const finishUnsaid = (session: Session, state: DictationState) => {
    finish(session, session.kept ?? state);
  };

  /** Ends `session` once its words are typed. */
  const finishTyped = async (session: Session) => {
    const lacks = await session.tidier.lacks;
    if (lacks > 0 && !at.offered) {
      at.offered = true;
      finish(session, DictationState.OfferedTidying(lacks));
    } else {
      finish(session, DictationState.Idle());
    }
  };

  /** Ends `session`, which can't start without a download of `bytes`. */
  const offer = async (session: Session, bytes: number) => {
    const lacks = await session.tidier.lacks;
    at.offered = true;
    finish(session, DictationState.Offered(bytes + lacks));
  };

  const hear = (session: Session, speech: Speech) => {
    if (at.session === session) {
      switch (speech.kind) {
        case "not_downloaded": {
          offer(session, speech.bytes).catch(report);
          break;
        }
        case "listening": {
          enter(DictationState.Listening(now(), [], at.unshown));
          break;
        }
        case "level": {
          if (at.state.kind === DictationStateKind.Listening) {
            const { levels, sinceMs } = at.state;
            enter(
              DictationState.Listening(
                sinceMs,
                [...levels, speech.level].slice(-LEVELS_KEPT),
                at.unshown,
              ),
            );
          }
          break;
        }
        case "partial": {
          at.said = speech.text;
          show(session);
          break;
        }
        case "transcribing": {
          enter(DictationState.Writing(at.unshown));
          break;
        }
        case "text": {
          at.said = speech.text;
          show(session);
          session.tidier
            .whole(speech.text)
            .then((said) => {
              // It may have been canceled meanwhile.
              if (at.session === session) {
                put(session, said.trim());
              }
            })
            .catch(report);
          break;
        }
      }
    }
  };

  /** Shows what was said so far: in the window, or on the desk if it can't. */
  const show = (session: Session) => {
    const { into, tidier, typing } = session;
    // Asked even while none show: it has them tidied meanwhile.
    const words = tidier.soFar(at.said);
    if (words !== "" && showsWords()) {
      at.shown = words;
      if (into === undefined || at.focused !== into) {
        showUnshown(words);
      } else {
        const settle = (unshown: string) => {
          // Later words may show elsewhere.
          if (at.session === session && at.shown === words) {
            showUnshown(unshown);
          }
        };
        typing.show(words, at.typedInto === into).then(
          (settled) => {
            settle(settled ? "" : words);
          },
          (why: unknown) => {
            report(why);
            settle(words);
          },
        );
      }
    }
  };

  /** Shows `words` on the desk, as no window shows them. */
  const showUnshown = (words: string) => {
    at.unshown = words;
    if (at.state.kind === DictationStateKind.Listening) {
      enter(DictationState.Listening(at.state.sinceMs, at.state.levels, words));
    } else if (at.state.kind === DictationStateKind.Writing) {
      enter(DictationState.Writing(words));
    }
  };

  /** Types `said` where it belongs, or keeps it. */
  const put = (session: Session, said: string) => {
    const { into, typing } = session;
    if (said === "") {
      finishUnsaid(session, DictationState.Idle());
    } else if (into === undefined) {
      finish(session, DictationState.Kept(said, KeptBecause.NoWindow));
    } else {
      typing.ready().then(() => {
        // It may have been canceled while a modifier was held.
        if (at.session === session) {
          putInto(into, session, said);
        }
      }, report);
    }
  };

  /** Types `said` into `into` if it still has the keyboard. */
  const putInto = (into: string, session: Session, said: string) => {
    if (at.focused !== into) {
      finish(session, DictationState.Kept(said, KeptBecause.WindowChanged));
    } else if (session.typing.moved()) {
      finish(session, DictationState.Kept(said, KeptBecause.CursorMoved));
    } else {
      session.typing.type(said, at.typedInto === into).then(
        () => {
          at.typedInto = into;
          return finishTyped(session);
        },
        (why: unknown) => {
          report(why);
          finish(session, DictationState.Kept(said, KeptBecause.NotTyped));
        },
      );
    }
  };

  const begin = () => {
    at.said = "";
    at.shown = "";
    at.unshown = "";
    const session: Session = {
      into: at.focused,
      kept: at.state.kind === DictationStateKind.Kept ? at.state : undefined,
      recording: record((speech) => {
        hear(session, speech);
      }),
      tidier: startTidying(() => {
        show(session);
      }),
      typing: startTyping(),
    };
    at.session = session;
    session.recording.ended.catch((why: unknown) => {
      report(why);
      // It may be running still, such as when it says what can't be read.
      session.recording.cancel();
      finishUnsaid(session, DictationState.Failed());
    });
  };

  const stopDownload = () => {
    const { downloading } = at;
    if (downloading !== undefined) {
      at.downloading = undefined;
      downloading.running.stop();
      enter(DictationState.Idle());
    }
  };

  const startDownload = () => {
    const begun: Downloading = {
      hidden: false,
      progress: undefined,
      running: download(({ bytes, held }) => {
        if (at.downloading === begun) {
          begun.progress = DictationState.Downloading(held, bytes);
          if (!begun.hidden) {
            enter(begun.progress);
          }
        }
      }),
    };
    at.downloading = begun;
    const settle = (state: DictationState) => {
      if (at.downloading === begun) {
        at.downloading = undefined;
        enter(state);
      }
    };
    begun.running.ended.then(
      () => {
        settle(DictationState.Ready());
      },
      (why: unknown) => {
        // One the user stopped ends as it should.
        if (at.downloading === begun) {
          report(why);
        }
        settle(DictationState.DownloadFailed());
      },
    );
  };

  return {
    cancel: () => {
      const { session } = at;
      if (session !== undefined) {
        session.recording.cancel();
        finishUnsaid(session, DictationState.Idle());
      }
    },
    dismiss: () => {
      if (at.session === undefined) {
        if (at.downloading !== undefined) {
          at.downloading.hidden = true;
        }
        enter(DictationState.Idle());
      }
    },
    download: () => {
      if (at.downloading === undefined) {
        startDownload();
      }
    },
    focus: (window) => {
      at.focused = window;
    },
    press: () => {
      const { downloading, session } = at;
      if (downloading !== undefined) {
        downloading.hidden = false;
        if (downloading.progress !== undefined) {
          enter(downloading.progress);
        }
      } else if (session === undefined) {
        begin();
      }
    },
    release: () => {
      at.session?.recording.stop();
    },
    state: () => at.state,
    stopDownload,
    subscribe: (onChange) => {
      listeners.add(onChange);
      return () => {
        listeners.delete(onChange);
      };
    },
  };
};
