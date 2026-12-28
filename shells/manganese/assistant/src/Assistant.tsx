import { AssistantFailureKind } from "@domicile-desktop/sdk/assistant";
import { logger } from "@domicile-desktop/sdk/logger";
import { hideFromCaptures } from "@domicile-desktop/sdk/portal";
import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { useScreenRegion } from "@domicile-desktop/sdk-component-library/DisplayProvider";
import type { ReactNode } from "react";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { css } from "../styled-system/css";
import { flex } from "../styled-system/patterns";
import { AnswerVoice } from "./AnswerVoice";
import { AskingCard } from "./AskingCard";
import { AssistantCard } from "./AssistantCard";
import { Composer } from "./Composer";
import type { Card } from "./card";
import { CardKind, cardOf } from "./card";
import type { Assisting } from "./create-assisting";
import type { DeskWindow } from "./desk-window";
import type { AssistingState } from "./state";
import { VoiceKind, waitsForWords } from "./state";
import { TalkingCard } from "./TalkingCard";
import type { DrawWindow } from "./useWorkPicture";
import { WorkingCard } from "./WorkingCard";

const log = logger("assistant");

type Props = {
  assisting: Assisting;
  draw: DrawWindow;
  onShow: (window: DeskWindow) => void;
  /** The screen to show on: the one with the keyboard. */
  screen: string;
  /** The window the user is in. */
  userWindow: DeskWindow | undefined;
  /** The window it works in, or worked in last. */
  workWindow: DeskWindow | undefined;
};

/**
 * The assistant, at the bottom of `screen`: a text box, then what it is doing,
 * what it asks before a risky step, and what it did. It is left out of
 * recordings and casts.
 */
export const Assistant = ({ assisting, screen, ...views }: Props) => {
  const state = useSyncExternalStore(assisting.subscribe, assisting.state);
  const card = cardOf(state);
  return card.kind === CardKind.Closed ? undefined : (
    <Floating assisting={assisting} card={card.kind} screen={screen}>
      <Shown assisting={assisting} card={card} state={state} {...views} />
    </Floating>
  );
};

const Shown = ({
  assisting,
  card,
  draw,
  onShow,
  state,
  userWindow,
  workWindow,
}: Omit<Props, "screen"> & {
  card: Exclude<Card, { kind: CardKind.Closed }>;
  state: AssistingState;
}) => {
  const composer = (placeholder: string) => (
    <Composer
      assisting={assisting}
      placeholder={placeholder}
      state={state}
      userWindow={userWindow}
    />
  );
  switch (card.kind) {
    case CardKind.Missing: {
      return (
        <AssistantCard
          action={<Close onClose={assisting.leave} />}
          title="The assistant isn’t installed"
        >
          <p className={softStyles}>
            Install domicile-assistant, then press the same keys again.
          </p>
        </AssistantCard>
      );
    }
    case CardKind.SignIn: {
      return (
        <AssistantCard
          action={<Close onClose={assisting.leave} />}
          notice={state.notice}
          onDownloadSpeech={assisting.downloadSpeech}
          onOpenSettings={assisting.openSettings}
          title="Meet your assistant"
        >
          <p className={wordsStyles}>
            Tell it what to do and it uses your apps for you, in windows of its
            own. It asks before it sends, pays or deletes.
          </p>
          <p className={wordsStyles}>
            Signing in, or adding a key, gives it full control. It can do
            anything you can: run programs, change your files, and act as you on
            sites you’re signed in to. Stop it any time from here or the bar.
          </p>
          <div className={buttonsStyles}>
            <Button onClick={assisting.signIn} variant="solid">
              Sign in with ChatGPT
            </Button>
            <Button onClick={assisting.openSettings} variant="outline">
              Use another model with an API key
            </Button>
          </div>
          <p className={softStyles}>
            It uses your ChatGPT plan’s limits. OpenAI gets what you ask and the
            windows it uses.
          </p>
        </AssistantCard>
      );
    }
    case CardKind.SigningIn: {
      return (
        <AssistantCard
          action={
            <Button onClick={assisting.cancelSignIn} variant="ghost">
              Cancel
            </Button>
          }
          title="Sign in with ChatGPT"
        >
          <p className={softStyles}>
            Finish in the browser window that opened. Your assistant is ready
            once you have.
          </p>
        </AssistantCard>
      );
    }
    case CardKind.Compose: {
      return (
        <AssistantCard
          notice={state.notice}
          onDownloadSpeech={assisting.downloadSpeech}
          onOpenSettings={assisting.openSettings}
        >
          {composer("Ask, or say what to do")}
        </AssistantCard>
      );
    }
    case CardKind.Talking: {
      return (
        <TalkingCard assisting={assisting} state={state} talk={card.talk} />
      );
    }
    case CardKind.Working: {
      return (
        <WorkingCard
          asked={card.asked}
          composer={
            state.typing ? composer("Say what to do instead") : undefined
          }
          draw={draw}
          listening={waitsForWords(state)}
          notice={state.notice}
          onDownloadSpeech={assisting.downloadSpeech}
          onOpenSettings={assisting.openSettings}
          onShow={onShow}
          onStop={assisting.stop}
          steps={card.steps}
          workWindow={workWindow}
        />
      );
    }
    case CardKind.Asking: {
      return (
        <AskingCard
          ask={card.ask}
          key={card.ask.id}
          onAnswer={assisting.answer}
          onStop={assisting.stop}
          typing={state.typing}
        />
      );
    }
    case CardKind.Answered: {
      return (
        <AssistantCard
          action={
            <>
              {state.voice.kind === VoiceKind.Speaking && (
                <Button onClick={assisting.hush} variant="ghost">
                  Stop talking
                </Button>
              )}
              <Close onClose={assisting.close} />
            </>
          }
          notice={state.notice}
          onDownloadSpeech={assisting.downloadSpeech}
          onOpenSettings={assisting.openSettings}
          title={answeredTitle(card)}
        >
          {card.answer !== "" && <p className={answerStyles}>{card.answer}</p>}
          {card.did && workWindow !== undefined && (
            <div>
              <Button
                onClick={() => {
                  onShow(workWindow);
                }}
                variant="outline"
              >
                Show the window
              </Button>
            </div>
          )}
          <AnswerVoice assisting={assisting} voice={state.voice} />
          {composer("Ask something else")}
        </AssistantCard>
      );
    }
    case CardKind.Failed: {
      const { again, title, words } = failureWords(card.why);
      return (
        <AssistantCard
          action={<Close onClose={assisting.close} />}
          notice={state.notice}
          onDownloadSpeech={assisting.downloadSpeech}
          onOpenSettings={assisting.openSettings}
          title={title}
        >
          <p className={softStyles}>{words}</p>
          {card.detail !== "" && <p className={detailStyles}>{card.detail}</p>}
          {again === "sign-in" && (
            <Button onClick={assisting.signIn} variant="solid">
              Sign in with ChatGPT
            </Button>
          )}
          {again === "settings" && (
            <Button onClick={assisting.openSettings} variant="solid">
              Open Settings
            </Button>
          )}
          {again !== "sign-in" && composer("Ask again, or something else")}
        </AssistantCard>
      );
    }
  }
};

const answeredTitle = ({
  answer,
  did,
}: Extract<Card, { kind: CardKind.Answered }>): string => {
  if (answer === "") {
    return "Stopped";
  } else {
    return did ? "Done" : "Assistant";
  }
};

/** Why it did not do it, and what the user can do about it. */
const failureWords = (
  why: AssistantFailureKind,
): { title: string; words: string; again: "ask" | "settings" | "sign-in" } => {
  switch (why) {
    case AssistantFailureKind.SignedOut: {
      return {
        again: "sign-in",
        title: "You’re signed out",
        words: "Sign in again to go on.",
      };
    }
    case AssistantFailureKind.LimitReached: {
      return {
        again: "ask",
        title: "Your ChatGPT plan is used up for now",
        words: "Try again once its limit resets.",
      };
    }
    case AssistantFailureKind.Unreachable: {
      return {
        again: "ask",
        title: "Couldn’t reach the model",
        words: "Check your connection, then try again.",
      };
    }
    case AssistantFailureKind.Refused: {
      return {
        again: "ask",
        title: "The model couldn’t answer",
        words: "Try again. If it keeps happening, pick another model.",
      };
    }
    case AssistantFailureKind.Desk: {
      return {
        again: "ask",
        title: "It couldn’t use your desktop",
        words: "Allow it when it asks to use your desktop, then try again.",
      };
    }
    case AssistantFailureKind.Key: {
      return {
        again: "settings",
        title: "Your API key didn’t work",
        words: "Remove it in Settings, then add a new one.",
      };
    }
    case AssistantFailureKind.Sound: {
      return {
        again: "ask",
        title: "Couldn’t use the microphone or speakers",
        words: "Check that both are connected, then try again.",
      };
    }
    case AssistantFailureKind.Keyring: {
      return {
        again: "sign-in",
        title: "Your keyring is locked",
        words:
          "The assistant keeps your sign-in in your keyring. Unlock it, then sign in.",
      };
    }
  }
};

const Close = ({ onClose }: { onClose: () => void }) => (
  <Button onClick={onClose} variant="ghost">
    Close
  </Button>
);

const Floating = ({
  assisting,
  card,
  children,
  screen,
}: {
  assisting: Assisting;
  card: CardKind;
  children: ReactNode;
  screen: string;
}) => {
  const region = useScreenRegion(screen);
  const floating = useRef<HTMLDivElement>(null);
  const { typing } = assisting.state();

  useEffect(() => {
    const drawn = floating.current;
    if (drawn === null) {
      throw new Error("the assistant is not drawn");
    }
    hideFromCaptures(drawn).catch((error: unknown) => {
      log.error("not hidden from captures", error);
    });
    drawn.addEventListener("mousedown", keepKeyboard);
    return () => {
      drawn.removeEventListener("mousedown", keepKeyboard);
    };
  }, []);

  // On the page, since Escape comes from whatever has the keyboard in it.
  useEffect(() => {
    const pressed = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        assisting.back();
      }
    };
    if (typing) {
      document.addEventListener("keydown", pressed);
    }
    return () => {
      document.removeEventListener("keydown", pressed);
    };
  }, [assisting, typing]);

  return (
    <div
      className={regionStyles}
      data-centered={card === CardKind.SignIn ? "" : undefined}
      style={region}
    >
      {typing && <Outside onPress={assisting.leave} />}
      <div className={floatingStyles} ref={floating}>
        {children}
      </div>
    </div>
  );
};

/**
 * All of the screen but the card: a press there puts it away. Windows report
 * no presses to the page, so this covers them while the card has the keyboard.
 */
const Outside = ({ onPress }: { onPress: () => void }) => {
  const outside = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const drawn = outside.current;
    drawn?.addEventListener("mousedown", onPress);
    return () => {
      drawn?.removeEventListener("mousedown", onPress);
    };
  }, [onPress]);
  return <div className={outsideStyles} ref={outside} />;
};

/**
 * A press would take the keyboard from the window the user is in, but for one
 * in the text box, which asks for it.
 */
const keepKeyboard = (event: MouseEvent): void => {
  if (!(event.target instanceof HTMLInputElement)) {
    event.preventDefault();
  }
};

const wordsStyles = css({ lineHeight: "relaxed", margin: 0 });

const answerStyles = css({
  fontSize: "lg",
  lineHeight: "relaxed",
  margin: 0,
  maxBlockSize: 64,
  overflowY: "auto",
  whiteSpace: "pre-wrap",
});

const buttonsStyles = flex({ gap: 2, wrap: "wrap" });

const softStyles = css({
  color: "textSoft",
  lineHeight: "relaxed",
  margin: 0,
});

const detailStyles = css({
  backgroundColor: "fillSubtle",
  borderRadius: "lg",
  color: "textSoft",
  fontSize: "sm",
  margin: 0,
  maxBlockSize: 32,
  overflowWrap: "anywhere",
  overflowY: "auto",
  padding: 3,
});

// Spans the screen so its content can sit at its foot; takes no clicks itself.
const regionStyles = css({
  "&[data-centered]": { alignItems: "center" },
  alignItems: "flex-end",
  display: "flex",
  inset: 0,
  justifyContent: "center",
  paddingBlock: 10,
  pointerEvents: "none",
  position: "fixed",
  zIndex: "toast",
});

const outsideStyles = css({
  inset: 0,
  pointerEvents: "auto",
  position: "absolute",
});

// Its own stacking context and group, or Element Capture will not leave it
// out. Springs in from the edge of the screen it sits at.
const floatingStyles = css({
  _starting: {
    transform: "translateY(calc(100% + {spacing.10}))",
  },
  borderRadius: "xl",
  isolation: "isolate",
  pointerEvents: "auto",
  position: "relative",
  transition: "transform {durations.springs.smooth} {easings.springs.smooth}",
});
