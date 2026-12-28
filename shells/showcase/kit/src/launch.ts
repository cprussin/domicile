// What a shell opens.

import { typedAddress } from "@domicile-desktop/manganese-address/typed-address";
import type { Domicile } from "@domicile-desktop/sdk/desktop/desktop";
import { logger } from "@domicile-desktop/sdk/logger";
import type { InstalledApp } from "@domicile-desktop/sdk/system";
import { useDomicile } from "@domicile-desktop/sdk-react/domicile-provider";
import { useMemo } from "react";

const log = logger("showcase");

export type Launch = {
  app: (app: InstalledApp) => void;
  /** The home folder, in whatever application opens folders. */
  home: () => void;
  terminal: () => void;
  /** A typed address, or a search for typed words. */
  web: (typed: string) => void;
};

export const useLaunch = (): Launch => {
  const domicile = useDomicile();
  return useMemo(() => launching(domicile), [domicile]);
};

export const launching = (
  domicile: Pick<Domicile, "apps" | "browser" | "processes">,
): Launch => {
  const launch = (command: readonly string[], origin: "launcher" | "shell") => {
    domicile.processes.launch(command, origin);
  };
  const terminal = () => {
    domicile.apps
      .terminal()
      .then((result) => {
        result.match({
          Err: (error) => {
            log.error("cannot find the desk's terminal", error);
          },
          Ok: (argv) => {
            argv.match({
              None: () => {
                log.warn("the desk's config names no terminal");
              },
              Some: (command) => {
                launch(command, "shell");
              },
            });
          },
        });
      })
      .catch((error: unknown) => {
        log.error("cannot find the desk's terminal", error);
      });
  };
  return {
    app: ({ command }) => {
      launch(command, "launcher");
    },
    home: () => {
      domicile.apps
        // The home folder is the empty path.
        .openers("")
        .then((result) => {
          result.match({
            Err: (error) => {
              log.error("nothing opens the home folder", error);
            },
            Ok: ({ known, openers: [first] }) => {
              // With none known, these are every application.
              if (first === undefined || !known) {
                terminal();
              } else {
                launch(first.command, "shell");
              }
            },
          });
        })
        .catch((error: unknown) => {
          log.error("nothing opens the home folder", error);
        });
    },
    terminal,
    web: (typed) => {
      const address = typedAddress(typed);
      if (address !== undefined) {
        domicile.browser.open(address.url);
      }
    },
  };
};
