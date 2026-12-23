import type { Domicile } from "@domicile-desktop/sdk/desktop/desktop";
import { logger } from "@domicile-desktop/sdk/logger";
import { perDesktop } from "@domicile-desktop/sdk/per-desktop";
import { eachOf } from "@domicile-desktop/sdk/streams";
import type { Listening } from "@domicile-desktop/sdk/system";
import type { SharedWatch } from "@domicile-desktop/sdk-react/shared-watch";
import { sharedWatch } from "@domicile-desktop/sdk-react/shared-watch";

const log = logger("idle-inhibitor");

/**
 * What the compositor calls a hold the shell took through the portal, like
 * this eye's own. See docs/IDLE.md.
 */
const SHELL = "domicile";

/**
 * What else holds the desk awake: the windows and applications with idle
 * inhibitors, watched once for every bar. Leaves out the shell's own hold,
 * which the eye shows as pressed. Failures are logged.
 */
export const deskIdleHolds = perDesktop(
  ({ session }: Pick<Domicile, "session">): SharedWatch<readonly string[]> =>
    sharedWatch((onHolders) => {
      const started = session.idleHolds().then((result) =>
        result.match<Listening<readonly string[]> | undefined>({
          Err: (error) => {
            logFailure(error);
            return undefined;
          },
          Ok: (listening) => {
            eachOf(listening.items, (holders) => {
              onHolders(holders.filter((holder) => holder !== SHELL));
            }).catch(logFailure);
            return listening;
          },
        }),
      );
      return () => {
        started
          .then((listening) => {
            listening?.stop();
          })
          .catch(logFailure);
      };
    }),
);

const logFailure = (error: unknown): void => {
  log.error("could not watch what holds the desk awake", error);
};
