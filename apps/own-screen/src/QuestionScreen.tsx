import { useEffect, useState } from "react";

import { css } from "../styled-system/css";
import { flex } from "../styled-system/patterns";
import type { Answer } from "./browser";
import { DomicileMark } from "./DomicileMark";
import { FirstUse } from "./FirstUse";
import { OneMore } from "./OneMore";
import type { Question } from "./question";

type Props = {
  onAnswer: (answer: Answer) => void;
  /** Called once the question is on the page. */
  onDrawn: () => void;
  question: Question;
};

/** The whole screen: who is asking, over the question. */
export const QuestionScreen = ({ onAnswer, onDrawn, question }: Props) => {
  // The screen stays up until the browser hears the answer, so the buttons are
  // still there after a press.
  const [answered, setAnswered] = useState(false);
  useEffect(() => {
    onDrawn();
  }, [onDrawn]);
  const settle = (answer: Answer) => {
    setAnswered(true);
    onAnswer(answer);
  };
  const Asked = question.firstUse ? FirstUse : OneMore;
  return (
    <div className={screenStyles}>
      <header className={stripStyles}>
        <DomicileMark />
        <span className={askingStyles}>Domicile is asking</span>
        <span className={aboutStyles}>
          {question.firstUse
            ? `about ${question.name}, a shell you haven't used before`
            : `because ${question.name} wants something new`}
        </span>
      </header>
      <main className={mainStyles}>
        <Asked answered={answered} onAnswer={settle} question={question} />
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
