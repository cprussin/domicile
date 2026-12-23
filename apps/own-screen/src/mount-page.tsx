import { SHELL_APP_ID } from "@domicile-desktop/sdk/portal";
import { createRoot } from "react-dom/client";
import { AgentAsks } from "./AgentAsks";
import { AppAsks } from "./AppAsks";
import type { AppAnswer, AppRequest } from "./app-request";
import { appRequestSchema } from "./app-request";
import type { Send, SiteAnswer } from "./browser";
import { answer, answerApp, answerSite, drew, ready } from "./browser";
import { QuestionScreen } from "./QuestionScreen";
import { questionSchema } from "./question";
import { Screen } from "./Screen";
import { ShareAsks } from "./ShareAsks";
import { SiteAsks, whySite } from "./SiteAsks";
import { siteRequestSchema } from "./site-request";

/** Shows a question, as the browser sent it. */
export type Ask = (question: unknown) => void;

/** The page's two ways to the browser. */
export type Browser = {
  /** Has the browser call `ask` for each thing an application wants. */
  listenForApps: (ask: Ask) => void;
  /** Has the browser call `ask` for each question about a shell. */
  listenForShells: (ask: Ask) => void;
  /** Has the browser call `ask` for each thing a website wants. */
  listenForSites: (ask: Ask) => void;
  send: Send;
};

/**
 * Mounts the page in `root` and says it is ready. Each question the
 * browser asks replaces the one on the page.
 */
export const mountPage = (
  root: HTMLElement,
  { listenForApps, listenForShells, listenForSites, send }: Browser,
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
    const app = appRequestSchema.parse(asked);
    const { id } = app.request;
    react.render(
      <Screen
        about={whyFor(app)}
        key={`app ${id.toString()}`}
        onAnswer={(given: AppAnswer) => {
          answerApp(send, id, given);
        }}
        onDrawn={drawn}
      >
        {(settle) => <AppQuestion {...settle} {...app} />}
      </Screen>,
    );
  });
  listenForSites((asked) => {
    const { id, origin, permissions } = siteRequestSchema.parse(asked);
    react.render(
      <Screen
        about={whySite({ origin, permissions })}
        key={`site ${id.toString()}`}
        onAnswer={(given: SiteAnswer) => {
          answerSite(send, id, given);
        }}
        onDrawn={drawn}
      >
        {(settle) => (
          <SiteAsks {...settle} origin={origin} permissions={permissions} />
        )}
      </Screen>,
    );
  });
  ready(send);
};

const whyFor = ({ asker, request }: AppRequest): string => {
  switch (request.kind) {
    case "agent":
      return `because ${request.body.agent} wants to use your desktop`;
    case "screen_cast":
      return request.app_id === SHELL_APP_ID
        ? "because your shell wants to record your screen"
        : `because ${asker} wants to show your screen`;
    default:
      return `because ${asker} needs your OK`;
  }
};

const AppQuestion = ({
  apps,
  offers,
  request,
  ...props
}: AppRequest & {
  answered: boolean;
  onAnswer: (answer: AppAnswer) => void;
}) => {
  switch (request.kind) {
    case "agent":
      return (
        <AgentAsks
          answered={props.answered}
          apps={apps}
          body={request.body}
          onAnswer={props.onAnswer}
        />
      );
    case "screen_cast":
      return (
        <ShareAsks
          {...props}
          multiple={request.body.multiple}
          offers={offers}
          records={request.app_id === SHELL_APP_ID}
        />
      );
    default:
      return <AppAsks {...props} request={request} />;
  }
};
