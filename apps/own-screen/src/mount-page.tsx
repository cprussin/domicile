import { createRoot } from "react-dom/client";
import { AppAsks } from "./AppAsks";
import type { AppAnswer } from "./app-request";
import { appRequestSchema } from "./app-request";
import type { Send } from "./browser";
import { answer, answerApp, drew, ready } from "./browser";
import { QuestionScreen } from "./QuestionScreen";
import { questionSchema } from "./question";
import { Screen } from "./Screen";

/** Shows a question, as the browser sent it. */
export type Ask = (question: unknown) => void;

/** The page's two ways to the browser. */
export type Browser = {
  /** Has the browser call `ask` for each thing an application wants. */
  listenForApps: (ask: Ask) => void;
  /** Has the browser call `ask` for each question about a shell. */
  listenForShells: (ask: Ask) => void;
  send: Send;
};

/**
 * Mounts the page in `root` and says it is ready. Each question the
 * browser asks replaces the one on the page.
 */
export const mountPage = (
  root: HTMLElement,
  { listenForApps, listenForShells, send }: Browser,
): void => {
  const react = createRoot(root);
  const drawn = () => {
    drew(send);
  };
  listenForShells((asked) => {
    const question = questionSchema.parse(asked);
    react.render(
      <QuestionScreen
        // A new question starts with every switch off.
        key={`shell ${question.id.toString()}`}
        onAnswer={(given) => {
          answer(send, question.id, given);
        }}
        onDrawn={drawn}
        question={question}
      />,
    );
  });
  listenForApps((asked) => {
    const request = appRequestSchema.parse(asked);
    const { id } = request.request;
    react.render(
      <Screen
        about={`because ${request.asker} needs your OK`}
        key={`app ${id.toString()}`}
        onAnswer={(given: AppAnswer) => {
          answerApp(send, id, given);
        }}
        onDrawn={drawn}
      >
        {(settle) => <AppAsks {...settle} request={request} />}
      </Screen>,
    );
  });
  ready(send);
};
