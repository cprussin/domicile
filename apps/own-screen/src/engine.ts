// The pages' two ways to the engine: what the browser process calls on them,
// and `chrome.send`, which only a chrome:// page has.

import type { HearFolders, Send } from "./browser";
import type { Ask, Browser } from "./mount-page";
import type { TrialBrowser } from "./mount-trial";

declare global {
  var askAboutShell: Ask | undefined;
  var askForApp: Ask | undefined;
  var askForSite: Ask | undefined;
  var hearFolders: HearFolders | undefined;
  var askAboutTrial: Ask | undefined;
  const chrome: { send: Send };
}

const send: Send = (message, args = []) => {
  chrome.send(message, args);
};

export const engine: { question: Browser; trial: TrialBrowser } = {
  question: {
    listenForApps: (ask) => {
      globalThis.askForApp = ask;
    },
    listenForFolders: (hear) => {
      globalThis.hearFolders = hear;
    },
    listenForShells: (ask) => {
      globalThis.askAboutShell = ask;
    },
    listenForSites: (ask) => {
      globalThis.askForSite = ask;
    },
    send,
  },
  trial: {
    listen: (ask) => {
      globalThis.askAboutTrial = ask;
    },
    send,
  },
};
