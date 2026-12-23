import { createRoot } from "react-dom/client";

import type { Send } from "./browser";
import { answer, drew, ready } from "./browser";
import { QuestionScreen } from "./QuestionScreen";
import { questionSchema } from "./question";

/** Shows a question, as the browser sent it. */
export type Ask = (question: unknown) => void;

/** The page's two ways to the browser. */
export type Browser = {
  /** Has the browser call `ask` for each question. */
  listen: (ask: Ask) => void;
  send: Send;
};

/**
 * Mounts the page in `root` and says it is ready. Each question the
 * browser asks replaces the one on the page.
 */
export const mountPage = (
  root: HTMLElement,
  { listen, send }: Browser,
): void => {
  const react = createRoot(root);
  const drawn = () => {
    drew(send);
  };
  listen((asked) => {
    const question = questionSchema.parse(asked);
    react.render(
      <QuestionScreen
        // A new question starts with every switch off.
        key={question.id}
        onAnswer={(given) => {
          answer(send, question.id, given);
        }}
        onDrawn={drawn}
        question={question}
      />,
    );
  });
  ready(send);
};
