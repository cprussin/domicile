import type { Result } from "@cprussin/option-result";
import type { Domicile } from "@domicile-desktop/sdk/desktop/desktop";
import type { SystemError } from "@domicile-desktop/sdk/system";
import { SystemErrorKind } from "@domicile-desktop/sdk/system";

import type { BluetoothActions } from "./bluetooth-actions";

/**
 * Stops scanning on `adapter`, once the desktop unlocks if the lock refuses
 * it, as when locking closed the panel. BlueZ scans until it is asked to stop.
 */
export const stopScanning = async (
  host: Domicile,
  actions: Pick<BluetoothActions, "stopDiscovery">,
  adapter: string,
): Promise<Result<"done", SystemError>> => {
  const answer = await actions.stopDiscovery(host, adapter);
  const refused = answer.match({
    Err: ({ kind }) => kind === SystemErrorKind.Locked,
    Ok: () => false,
  });
  if (refused) {
    await unlocked(host.session);
    return stopScanning(host, actions, adapter);
  } else {
    return answer;
  }
};

/** Settles at the next unlock, which comes after the refusal it is awaited for. */
const unlocked = (session: Domicile["session"]): Promise<void> =>
  new Promise((resolve) => {
    const stop = session.on("lockchange", () => {
      if (session.locked === false) {
        stop();
        resolve();
      }
    });
  });
