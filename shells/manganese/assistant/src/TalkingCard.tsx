import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { MicrophoneIcon } from "@phosphor-icons/react/dist/ssr/Microphone";
import type { CSSProperties } from "react";
import { css } from "../styled-system/css";
import { hstack } from "../styled-system/patterns";
import { AnswerVoice } from "./AnswerVoice";
import { AssistantCard } from "./AssistantCard";
import { lastAnswer } from "./card";
import type { Assisting } from "./create-assisting";
import { SharedWindow } from "./SharedWindow";
import type { AssistingState, Talk } from "./state";
import { LEVELS_KEPT, ListensUntil, ServiceKind, TalkKind } from "./state";

type Props = {
  assisting: Assisting;
  state: AssistingState;
  talk: Exclude<Talk, { kind: TalkKind.Off }>;
};

/**
 * Says whether the microphone is on, with how loud it is, the words so far, and
 * what ends it. Hands-free, the last answer stays until the next words.
 */
export const TalkingCard = ({ assisting, state, talk }: Props) => {
  const { calling, handsFree, service, shares, voice, window } = state;
  const words = talk.kind === TalkKind.Starting ? "" : (talk.words ?? "");
  const answer =
    handsFree && words === "" && service.kind === ServiceKind.Running
      ? lastAnswer(service.state.entries)
      : undefined;
  return (
    <AssistantCard
      action={<Ends assisting={assisting} talk={talk} />}
      title={calling ? callTitleOf(talk) : titleOf(talk)}
    >
      {answer !== undefined && <p className={answerStyles}>{answer}</p>}
      {!calling && (
        <Levels levels={talk.kind === TalkKind.Listening ? talk.levels : []} />
      )}
      {words !== "" && <p className={wordsStyles}>{words}</p>}
      <div className={rowStyles}>
        <SharedWindow
          onShare={assisting.share}
          shares={shares}
          window={window}
        />
        <span className={heardStyles}>
          <MicrophoneIcon size={16} />
          {calling ? "Heard by OpenAI" : "Heard on this computer"}
        </span>
      </div>
      {handsFree && !calling && (
        <AnswerVoice assisting={assisting} voice={voice} />
      )}
    </AssistantCard>
  );
};

const titleOf = (talk: Props["talk"]): string => {
  switch (talk.kind) {
    case TalkKind.Starting: {
      return "Turning the microphone on";
    }
    case TalkKind.Listening: {
      return "Listening";
    }
    case TalkKind.Writing: {
      return "Writing what you said";
    }
  }
};

const callTitleOf = (talk: Props["talk"]): string =>
  talk.kind === TalkKind.Starting ? "Calling" : "Listening";

/** What ends the talk: letting go of the chord, or a press here. */
const Ends = ({ assisting, talk }: Pick<Props, "assisting" | "talk">) => {
  const until = talk.kind === TalkKind.Listening ? talk.until : undefined;
  switch (until) {
    case ListensUntil.Release: {
      return <span className={hintStyles}>Let go to send</span>;
    }
    case ListensUntil.Pause: {
      return (
        <Button onClick={assisting.back} variant="outline">
          Stop listening
        </Button>
      );
    }
    case ListensUntil.Press:
    case undefined: {
      return (
        <>
          <Button onClick={assisting.back} variant="ghost">
            Cancel
          </Button>
          {until === ListensUntil.Press && (
            <Button onClick={assisting.finishTalking} variant="solid">
              Send
            </Button>
          )}
        </>
      );
    }
  }
};

const Levels = ({ levels }: { levels: readonly number[] }) => (
  <div aria-hidden className={levelsStyles}>
    {Array.from({ length: LEVELS_KEPT }, (_, bar) => (
      <span
        className={levelStyles}
        key={bar}
        // Inline because the level is a runtime value Panda cannot extract.
        style={
          {
            "--assistant-level": levels[bar - LEVELS_KEPT + levels.length] ?? 0,
          } as CSSProperties
        }
      />
    ))}
  </div>
);

const answerStyles = css({
  lineHeight: "relaxed",
  margin: 0,
  maxBlockSize: 48,
  overflowY: "auto",
  whiteSpace: "pre-wrap",
});

const wordsStyles = css({
  fontSize: "lg",
  lineHeight: "relaxed",
  margin: 0,
  maxBlockSize: 48,
  overflowY: "auto",
});

const hintStyles = css({ color: "textSoft" });

const levelsStyles = hstack({ blockSize: 11, gap: 1 });

// Each bar is full height and scaled, so a level changes without layout. A
// quiet one is a dot.
const levelStyles = css({
  backgroundColor: "accent",
  blockSize: "full",
  borderRadius: "full",
  inlineSize: 1.5,
  transform: "scaleY(calc(0.15 + 0.85 * var(--assistant-level)))",
});

const rowStyles = hstack({ gap: 2.5, justifyContent: "space-between" });

const heardStyles = hstack({
  color: "textSoft",
  flexShrink: 0,
  fontSize: "sm",
  gap: 1.5,
  marginInlineStart: "auto",
});
