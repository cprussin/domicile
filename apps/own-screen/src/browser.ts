// What the page says to the browser process, over `chrome.send`. See
// docs/architecture/OWN-SCREEN.md.

import type { Permission } from "@domicile-desktop/sdk/permission";

import type { AppAnswer } from "./app-request";

/** `chrome.send`, which only a chrome:// page has. */
export type Send = (message: string, args?: readonly unknown[]) => void;

export type Answer =
  { kind: "agreed"; allowed: readonly Permission[] } | { kind: "declined" };

/** What the page asks of the user's folders, by absolute path. */
export type FoldersAsk = {
  kind: "create" | "find" | "list" | "userDirs";
  path: string;
};

/** Hears the reply to the {@link FoldersAsk} sent under `id`. */
export type HearFolders = (id: number, reply: unknown) => void;

/** The user's answer to a website. */
export type SiteAnswer = "allow" | "deny";

/** The absolute paths a website gets or saves to. */
export type SiteFilesAnswer = "cancel" | readonly string[];

/** The user's answer to what the browser asks for a website. */
export type SitePromptAnswer =
  | {
      /**
       * The entry picked, where one is; the id of a device; 1 to open links
       * like one unasked from then on.
       */
      choice: number;
      kind: "allow";
      /** What the user typed, where they type. */
      text: string;
    }
  | { kind: "deny" };

/** The user's answer to a website that asks for a name and password. */
export type SiteSignInAnswer =
  { kind: "allow"; password: string; username: string } | { kind: "deny" };

/** The user's answer to a step of signing in with an account. */
export type SiteIdentityAnswer = {
  /** The account or the provider meant; 0 for the others. */
  index: number;
  kind: "choose" | "dismiss" | "more-details" | "sign-in-to-provider";
};

/** Says the page can take a question. */
export const ready = (send: Send): void => {
  send("ready");
};

/** Says the question is drawn, so the screen can go up. */
export const drew = (send: Send): void => {
  send("drew");
};

/** Answers the question `id` names. */
export const answer = (send: Send, id: number, given: Answer): void => {
  switch (given.kind) {
    case "agreed":
      send("answer", [id, given.kind, given.allowed]);
      break;
    case "declined":
      send("answer", [id, given.kind]);
      break;
  }
};

/** Asks something of the user's folders; the reply comes under `id`. */
export const askFolders = (send: Send, id: number, ask: FoldersAsk): void => {
  send("folders", [id, ask]);
};

/** Answers the website whose question `id` names. */
export const answerSite = (
  send: Send,
  id: number,
  given: SiteAnswer | SiteFilesAnswer,
): void => {
  send("answer", [id, given]);
};

/** Answers the browser's question `id` for a website. */
export const answerSitePrompt = (
  send: Send,
  id: number,
  given: SitePromptAnswer,
): void => {
  switch (given.kind) {
    case "allow":
      send("answer", [id, given.kind, given.choice, given.text]);
      break;
    case "deny":
      send("answer", [id, given.kind]);
      break;
  }
};

/** Answers the website that asked for a name and password as `id`. */
export const answerSiteSignIn = (
  send: Send,
  id: number,
  given: SiteSignInAnswer,
): void => {
  switch (given.kind) {
    case "allow":
      send("answer", [id, given.kind, given.username, given.password]);
      break;
    case "deny":
      send("answer", [id, given.kind]);
      break;
  }
};

/** Answers the step of signing in that `id` names. */
export const answerSiteIdentity = (
  send: Send,
  id: number,
  given: SiteIdentityAnswer,
): void => {
  send("answer", [id, given.kind, given.index]);
};

/** Answers the application whose request `id` names. */
export const answerApp = (send: Send, id: number, given: AppAnswer): void => {
  send("answer", [id, given]);
};
