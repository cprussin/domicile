import type { Answer } from "./browser";
import { FirstUse } from "./FirstUse";
import { OneMore } from "./OneMore";
import type { Question } from "./question";
import { Screen } from "./Screen";
import { TakenDown } from "./TakenDown";

type Props = {
  onAnswer: (answer: Answer) => void;
  /** Called once the question is on the page. */
  onDrawn: () => void;
  question: Question;
};

/** Asks what a shell may do, or whether to stop using it. */
export const QuestionScreen = ({ onAnswer, onDrawn, question }: Props) => (
  <Screen about={whyAsked(question)} onAnswer={onAnswer} onDrawn={onDrawn}>
    {(settle) => <Asked {...settle} question={question} />}
  </Screen>
);

const whyAsked = ({ firstUse, name, takenDown }: Question): string => {
  if (takenDown === undefined) {
    return firstUse
      ? `about ${name}, a shell you haven't used before`
      : `because ${name} wants something new`;
  } else {
    return `because ${name} was taken down`;
  }
};

const Asked = ({
  question,
  ...settle
}: {
  answered: boolean;
  onAnswer: (answer: Answer) => void;
  question: Question;
}) => {
  if (question.takenDown === undefined) {
    return question.firstUse ? (
      <FirstUse {...settle} question={question} />
    ) : (
      <OneMore {...settle} question={question} />
    );
  } else {
    return (
      <TakenDown
        {...settle}
        name={question.name}
        shell={question.shell}
        why={question.takenDown}
      />
    );
  }
};
