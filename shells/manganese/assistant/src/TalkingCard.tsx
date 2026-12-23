import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { MicrophoneIcon } from "@phosphor-icons/react/dist/ssr/Microphone";
import type { CSSProperties } from "react";
import { css } from "../styled-system/css";
import { hstack } from "../styled-system/patterns";
import { AssistantCard } from "./AssistantCard";
import type { Assisting } from "./create-assisting";
import type { DeskWindow } from "./desk-window";
import { SharedWindow } from "./SharedWindow";
import type { Talk } from "./state";
import { LEVELS_KEPT, ListensUntil, TalkKind } from "./state";

type Props = {
  assisting: Assisting;
  shares: boolean;
  talk: Exclude<Talk, { kind: TalkKind.Off }>;
  window: DeskWindow | undefined;
};

/**
 * Says whether the microphone is on, with how loud it is, and what ends it.
 * The words come once it is off: they are written all at once.
 */
export const TalkingCard = ({ assisting, shares, talk, window }: Props) => (
  <AssistantCard
    action={<Ends assisting={assisting} talk={talk} />}
    title={titleOf(talk)}
  >
    <Levels levels={talk.kind === TalkKind.Listening ? talk.levels : []} />
    <div className={rowStyles}>
      <SharedWindow onShare={assisting.share} shares={shares} window={window} />
      <span className={heardStyles}>
        <MicrophoneIcon size={16} />
        Heard on this computer
      </span>
    </div>
  </AssistantCard>
);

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

/** What ends the talk: letting go of the chord, or a press here. */
const Ends = ({ assisting, talk }: Pick<Props, "assisting" | "talk">) =>
  talk.kind === TalkKind.Listening && talk.until === ListensUntil.Release ? (
    <span className={hintStyles}>Let go to send</span>
  ) : (
    <>
      <Button onClick={assisting.back} variant="ghost">
        Cancel
      </Button>
      {talk.kind === TalkKind.Listening && (
        <Button onClick={assisting.finishTalking} variant="solid">
          Send
        </Button>
      )}
    </>
  );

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
