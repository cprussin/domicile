import { SHELL_APP_ID } from "@domicile-desktop/sdk/portal";
import type { Folders } from "@domicile-desktop/sdk-component-library/folders";
import { createRoot } from "react-dom/client";
import { AgentAsks } from "./AgentAsks";
import { AppAsks } from "./AppAsks";
import type { AppAnswer, AppRequest } from "./app-request";
import { appRequestSchema } from "./app-request";
import type { HearFolders, Send, SiteAnswer, SiteFilesAnswer } from "./browser";
import { answer, answerApp, answerSite, drew, ready } from "./browser";
import { browserFolders } from "./browser-folders";
import { FileAsks, wantsOf } from "./FileAsks";
import { FolderAsks } from "./FolderAsks";
import { QuestionScreen } from "./QuestionScreen";
import { questionSchema } from "./question";
import { Screen } from "./Screen";
import { ShareAsks } from "./ShareAsks";
import { SiteAsks, whySite } from "./SiteAsks";
import { SiteFileAsks, whySiteFiles } from "./SiteFileAsks";
import type { SiteRequest } from "./site-request";
import { siteRequestSchema } from "./site-request";

/** Shows a question, as the browser sent it. */
export type Ask = (question: unknown) => void;

/** The page's two ways to the browser. */
export type Browser = {
  /** Has the browser call `ask` for each thing an application wants. */
  listenForApps: (ask: Ask) => void;
  /** Has the browser call `hear` with what it finds in the user's folders. */
  listenForFolders: (hear: HearFolders) => void;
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
  {
    listenForApps,
    listenForFolders,
    listenForShells,
    listenForSites,
    send,
  }: Browser,
): void => {
  const react = createRoot(root);
  const { folders, hear } = browserFolders(send);
  listenForFolders(hear);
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
        {(settle) => <AppQuestion {...settle} {...app} folders={folders} />}
      </Screen>,
    );
  });
  listenForSites((asked) => {
    const site = siteRequestSchema.parse(asked);
    react.render(
      <Screen
        about={whyForSite(site)}
        key={`site ${site.id.toString()}`}
        onAnswer={(given: SiteAnswer | SiteFilesAnswer) => {
          answerSite(send, site.id, given);
        }}
        onDrawn={drawn}
      >
        {(settle) => <SiteQuestion {...settle} folders={folders} site={site} />}
      </Screen>,
    );
  });
  ready(send);
};

const whyFor = ({ asker, for_a_shell, request }: AppRequest): string => {
  switch (request.kind) {
    case "agent":
      return `because ${request.body.agent} wants to use your desktop`;
    case "file_chooser":
      return for_a_shell
        ? `because ${asker} wants to see a folder`
        : `because ${asker} ${wantsOf(request.body)}`;
    case "screen_cast":
      return request.app_id === SHELL_APP_ID
        ? "because your shell wants to record your screen"
        : `because ${asker} wants to show your screen`;
    default:
      return `because ${asker} needs your OK`;
  }
};

const whyForSite = (site: SiteRequest): string => {
  switch (site.kind) {
    case "files":
      return whySiteFiles(site.origin, site.files);
    case "permissions":
      return whySite(site);
  }
};

const SiteQuestion = ({
  answered,
  folders,
  onAnswer,
  site,
}: {
  answered: boolean;
  folders: Folders;
  onAnswer: (answer: SiteAnswer | SiteFilesAnswer) => void;
  site: SiteRequest;
}) => {
  switch (site.kind) {
    case "files":
      return (
        <SiteFileAsks
          files={site.files}
          folders={folders}
          onAnswer={onAnswer}
          origin={site.origin}
        />
      );
    case "permissions":
      return (
        <SiteAsks
          answered={answered}
          onAnswer={onAnswer}
          origin={site.origin}
          permissions={site.permissions}
        />
      );
  }
};

const AppQuestion = ({
  apps,
  folders,
  for_a_shell,
  offers,
  request,
  ...props
}: AppRequest & {
  answered: boolean;
  folders: Folders;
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
    case "file_chooser":
      return for_a_shell ? (
        <FolderAsks
          asker={props.asker}
          body={request.body}
          folders={folders}
          onAnswer={props.onAnswer}
          shell={request.app_id}
        />
      ) : (
        <FileAsks
          asker={props.asker}
          body={request.body}
          folders={folders}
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
