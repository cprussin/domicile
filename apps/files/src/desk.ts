// What the app asks of the rest of the desktop.

import type { AppDomicile } from "@domicile-desktop/sdk/desktop/app-desktop";

export type Desk = {
  /** Opens a file in the user's app for it. */
  open: (path: string) => Promise<void>;
};

export const domicileDesk = (domicile: {
  processes: Pick<AppDomicile["processes"], "run">;
}): Desk => ({
  open: async (path) => {
    (await domicile.processes.run(["domicile", "open", path])).match({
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
