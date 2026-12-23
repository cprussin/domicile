// What the app asks of the rest of the desktop.

import type { AppDomicile } from "@domicile-desktop/sdk/desktop/app-desktop";

export type Desk = {
  copyText: (text: string) => Promise<void>;
  /** Opens a file in the user's app for it, or in the one with the id `app`. */
  open: (path: string, app?: string) => Promise<void>;
};

export const domicileDesk = (
  domicile: { processes: Pick<AppDomicile["processes"], "run"> },
  clipboard: Pick<Clipboard, "writeText"> = navigator.clipboard,
): Desk => ({
  copyText: (text) => clipboard.writeText(text),
  open: async (path, app) => {
    (
      await domicile.processes.run([
        "domicile",
        "open",
        ...(app === undefined ? [] : ["--with", app]),
        path,
      ])
    ).match({
      Err: ({ message }) => {
        throw new Error(message);
      },
      Ok: ({ code, stderr }) => {
        if (code !== 0) {
          throw new Error(stderr);
        }
      },
    });
  },
});
