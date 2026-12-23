import type { Answer } from "./browser";
import { FirstUse } from "./FirstUse";
import { OneMore } from "./OneMore";
import type { Question } from "./question";
import { Screen } from "./Screen";

type Props = {
  onAnswer: (answer: Answer) => void;
  /** Called once the question is on the page. */
  onDrawn: () => void;
  question: Question;
};

/** Asks what a shell may do. */
export const QuestionScreen = ({ onAnswer, onDrawn, question }: Props) => {
  const Asked = question.firstUse ? FirstUse : OneMore;
  return (
    <Screen
      about={
        question.firstUse
          ? `about ${question.name}, a shell you haven't used before`
          : `because ${question.name} wants something new`
      }
      onAnswer={onAnswer}
      onDrawn={onDrawn}
    >
      {(settle) => <Asked {...settle} question={question} />}
    </Screen>
  );
};
