import { AssistantStepStatus } from "@domicile-desktop/sdk/assistant";
import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { CheckIcon } from "@phosphor-icons/react/dist/ssr/Check";
import { MicrophoneIcon } from "@phosphor-icons/react/dist/ssr/Microphone";
import { XIcon } from "@phosphor-icons/react/dist/ssr/X";
import type { ReactNode } from "react";
import { css } from "../styled-system/css";
import { hstack, stack } from "../styled-system/patterns";
import { AssistantCard } from "./AssistantCard";
import type { Step } from "./card";
import type { DeskWindow } from "./desk-window";
import type { Notice } from "./state";
import type { DrawWindow } from "./useWorkPicture";
import { useWorkPicture } from "./useWorkPicture";

/** How many of the newest steps it lists. */
const STEPS_SHOWN = 4;

type Props = {
  asked: string;
  /** The text box, while the user changes its course. */
  composer: ReactNode | undefined;
  draw: DrawWindow;
  /** Whether the microphone is on, and waits for the user to speak. */
  listening: boolean;
  notice: Notice | undefined;
  onDownloadSpeech: () => void;
  onOpenSettings: () => void;
  onShow: (window: DeskWindow) => void;
  onStop: () => void;
  steps: readonly Step[];
  workWindow: DeskWindow | undefined;
};

/** What it is doing, with a picture of the window it works in, and Stop. */
export const WorkingCard = ({
  asked,
  composer,
  draw,
  listening,
  notice,
  onDownloadSpeech,
  onOpenSettings,
  onShow,
  onStop,
  steps,
  workWindow,
}: Props) => {
  const picture = useWorkPicture(workWindow, draw);
  const earlier = Math.max(0, steps.length - STEPS_SHOWN);
  return (
    <AssistantCard
      action={
        <Button onClick={onStop} variant="danger">
          Stop
        </Button>
      }
      notice={notice}
      onDownloadSpeech={onDownloadSpeech}
      onOpenSettings={onOpenSettings}
      title="Working"
    >
      <div className={workStyles}>
        <div className={wordsStyles}>
          <p className={askedStyles}>You: {asked}</p>
          {earlier > 0 && (
            <p className={askedStyles}>
              {earlier === 1
                ? "1 earlier step"
                : `${String(earlier)} earlier steps`}
            </p>
          )}
          <ul className={stepsStyles}>
            {steps.slice(earlier).map(({ status, text }, index) => (
              <li
                className={stepStyles}
                data-running={
                  status === AssistantStepStatus.Running ? "" : undefined
                }
                // Steps are only ever added at the end.
                key={earlier + index}
              >
                <Mark status={status} />
                {text}
              </li>
            ))}
          </ul>
        </div>
        {picture !== undefined && workWindow !== undefined && (
          <img
            alt={`${workWindow.title}, where it works`}
            className={pictureStyles}
            src={picture}
          />
        )}
      </div>
      {composer}
      <div className={footStyles}>
        {composer === undefined && (
          <span className={hintStyles}>
            {listening && <MicrophoneIcon aria-label="Listening:" size={16} />}
            Talk or type any time to change course
          </span>
        )}
        {workWindow !== undefined && (
          <span className={showStyles}>
            <Button
              onClick={() => {
                onShow(workWindow);
              }}
              variant="outline"
            >
              Watch it work
            </Button>
          </span>
        )}
      </div>
    </AssistantCard>
  );
};

const Mark = ({ status }: { status: AssistantStepStatus }) => {
  switch (status) {
    case AssistantStepStatus.Running: {
      return <span aria-hidden className={runningStyles} />;
    }
    case AssistantStepStatus.Done: {
      return (
        <span className={doneStyles}>
          <CheckIcon aria-label="Done:" size={16} weight="bold" />
        </span>
      );
    }
    case AssistantStepStatus.Failed: {
      return (
        <span className={failedStyles}>
          <XIcon aria-label="Didn’t work:" size={16} weight="bold" />
        </span>
      );
    }
  }
};

const workStyles = hstack({ alignItems: "flex-start", gap: 4.5 });

const wordsStyles = stack({ flexGrow: 1, gap: 3, minInlineSize: 0 });

const askedStyles = css({
  color: "textSoft",
  lineClamp: 2,
  margin: 0,
});

const stepsStyles = stack({ gap: 2, listStyle: "none", margin: 0, padding: 0 });

const stepStyles = hstack({
  "&[data-running]": { color: "foreground", fontWeight: "semibold" },
  alignItems: "flex-start",
  color: "textSoft",
  gap: 2.5,
  overflowWrap: "anywhere",
});

const doneStyles = css({
  color: "accent",
  display: "flex",
  flexShrink: 0,
  paddingBlockStart: 0.5,
});

const failedStyles = css({
  color: "danger",
  display: "flex",
  flexShrink: 0,
  paddingBlockStart: 0.5,
});

const runningStyles = css({
  backgroundColor: "agent",
  blockSize: 2,
  borderRadius: "full",
  flexShrink: 0,
  inlineSize: 2,
  marginBlock: 1.5,
  marginInline: 1,
});

const pictureStyles = css({
  blockSize: 36,
  border: "2px solid {colors.agent}",
  borderRadius: "lg",
  flexShrink: 0,
  inlineSize: 56,
  objectFit: "cover",
  objectPosition: "top",
});

const footStyles = hstack({ gap: 2.5 });

const hintStyles = hstack({
  color: "textSoft",
  fontSize: "sm",
  gap: 1.5,
});

const showStyles = css({ marginInlineStart: "auto" });
