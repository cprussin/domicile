import type { ReactNode } from "react";
import { useEffect, useState } from "react";

import { css } from "../styled-system/css";
import { flex } from "../styled-system/patterns";
import { DomicileMark } from "./DomicileMark";

type Props<Answer> = {
  /** Why Domicile asks, after "Domicile is asking". */
  about: string;
  children: (settle: {
    /** Whether the user answered. */
    answered: boolean;
    onAnswer: (answer: Answer) => void;
  }) => ReactNode;
  onAnswer: (answer: Answer) => void;
  /** Called once the question is on the page. */
  onDrawn: () => void;
};

/** The whole screen: who is asking, over the question. */
export const Screen = <Answer,>({
  about,
  children,
  onAnswer,
  onDrawn,
}: Props<Answer>) => {
  // The screen stays up until the browser hears the answer, so the buttons are
  // still there after a press.
  const [answered, setAnswered] = useState(false);
  useEffect(() => {
    onDrawn();
  }, [onDrawn]);
  return (
    <div className={screenStyles}>
      <header className={stripStyles}>
        <DomicileMark />
        <span className={askingStyles}>Domicile is asking</span>
        <span className={aboutStyles}>{about}</span>
      </header>
      <main className={mainStyles}>
        {children({
          answered,
          onAnswer: (answer) => {
            setAnswered(true);
            onAnswer(answer);
          },
        })}
      </main>
    </div>
  );
};

const screenStyles = flex({
  blockSize: "100vh",
  color: "foreground",
  direction: "column",
});

const stripStyles = flex({
  align: "center",
  blockSize: 19,
  flexShrink: 0,
  gap: 3,
  justify: "center",
  paddingInline: 6,
});

const askingStyles = css({
  flexShrink: 0,
  fontSize: "lg",
  fontWeight: "semibold",
});

const aboutStyles = css({ color: "muted", fontSize: "md", truncate: true });

const mainStyles = flex({
  align: "center",
  flex: 1,
  justify: "center",
  minBlockSize: 0,
  paddingBlockEnd: 11,
  paddingInline: 6,
});
