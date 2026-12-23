// The page's two ways to the engine: what the browser process calls on it, and
// `chrome.send`, which only a chrome:// page has.

import type { Send } from "./browser";
import type { Ask, Browser } from "./mount-page";

declare global {
  var askAboutShell: Ask | undefined;
  var askForApp: Ask | undefined;
  var askForSite: Ask | undefined;
  const chrome: { send: Send };
}

export const engine: Browser = {
  listenForApps: (ask) => {
    globalThis.askForApp = ask;
  },
  listenForShells: (ask) => {
    globalThis.askAboutShell = ask;
  },
  listenForSites: (ask) => {
    globalThis.askForSite = ask;
  },
  send: (message, args = []) => {
    chrome.send(message, args);
  },
};
