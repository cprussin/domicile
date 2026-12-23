import type { AssistantAsk } from "@domicile-desktop/sdk/assistant";
import { AssistantAnswer } from "@domicile-desktop/sdk/assistant";
import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { Switch } from "@domicile-desktop/sdk-component-library/Switch";
import { useEffect, useRef, useState } from "react";
import { css } from "../styled-system/css";
import { hstack, stack } from "../styled-system/patterns";
import { AssistantCard } from "./AssistantCard";

/**
 * How long Allow waits for the card to be seen: a press already on its way to
 * what the card came up over must not allow anything.
 */
const SEEN_MS = 500;

type Props = {
  ask: AssistantAsk;
  onAnswer: (id: string, answer: AssistantAnswer) => void;
  onStop: () => void;
  /** Whether the card has the keyboard. */
  typing: boolean;
};

/**
 * Asks before a risky step. Only a press answers it: it never takes the
 * keyboard by itself, and what the user was typing when it came up can't
 * answer it.
 */
export const AskingCard = ({ ask, onAnswer, onStop, typing }: Props) => {
  const refuse = useRef<HTMLButtonElement>(null);
  const [typingAlready] = useState(typing);
  const [seen, setSeen] = useState(false);
  const [stands, setStands] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSeen(true);
    }, SEEN_MS);
    return () => {
      clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (typing && !typingAlready) {
      refuse.current?.focus({ preventScroll: true });
    }
  }, [typing, typingAlready]);

  return (
    <AssistantCard title={`${ask.what}?`}>
      {ask.wrote.length > 0 && (
        <div className={wroteStyles}>
          <span className={softStyles}>It wrote</span>
          {ask.wrote.map((text, index) => (
            <p className={textStyles} key={index}>
              {text}
            </p>
          ))}
        </div>
      )}
      {ask.again !== undefined && (
        <Switch
          checked={stands}
          label={
            ask.again === ask.what
              ? "Don’t ask again for exactly this"
              : `Don’t ask again for ${ask.again}`
          }
          onCheckedChange={setStands}
        />
      )}
      <div className={buttonsStyles}>
        <Button onClick={onStop} variant="ghost">
          Stop
        </Button>
        <Button
          onClick={() => {
            onAnswer(ask.id, AssistantAnswer.No);
          }}
          ref={refuse}
          variant="outline"
        >
          Don’t
        </Button>
        <Button
          disabled={!seen}
          onClick={() => {
            onAnswer(
              ask.id,
              stands ? AssistantAnswer.YesFromNowOn : AssistantAnswer.Yes,
            );
          }}
          variant="solid"
        >
          Allow
        </Button>
      </div>
    </AssistantCard>
  );
};

const wroteStyles = stack({
  backgroundColor: "fillSubtle",
  borderRadius: "lg",
  gap: 1.5,
  maxBlockSize: 48,
  overflowY: "auto",
  paddingBlock: 3.5,
  paddingInline: 4,
});

const softStyles = css({ color: "textSoft" });

const textStyles = css({
  margin: 0,
  overflowWrap: "anywhere",
  whiteSpace: "pre-wrap",
});

const buttonsStyles = hstack({ gap: 2, justifyContent: "flex-end" });
