// What the app asks of the rest of the desktop.

import type { AppDomicile } from "@domicile-desktop/sdk/desktop/app-desktop";

export type Desk = {
  /** Closes the window. */
  close: () => void;
  copyText: (text: string) => Promise<void>;
  /** Opens a file in the user's app for it, or in the one with the id `app`. */
  open: (path: string, app?: string) => Promise<void>;
  /** Opens the user's terminal in a folder. */
  openTerminal: (folder: string) => Promise<void>;
};

export const domicileDesk = (
  domicile: { processes: Pick<AppDomicile["processes"], "run"> },
  clipboard: Pick<Clipboard, "writeText"> = navigator.clipboard,
): Desk => {
  const open = async (...args: readonly string[]) => {
    (await domicile.processes.run(["domicile", "open", ...args])).match({
      Err: ({ message }) => {
        throw new Error(message);
      },
      Ok: ({ code, stderr }) => {
        if (code !== 0) {
          throw new Error(stderr);
        }
      },
    });
  };
  return {
    close: () => {
      window.close();
    },
    copyText: (text) => clipboard.writeText(text),
    open: (path, app) =>
      app === undefined ? open(path) : open("--with", app, path),
    openTerminal: (folder) => open("--terminal", folder),
  };
};
