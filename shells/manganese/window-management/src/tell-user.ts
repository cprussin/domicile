import type { Domicile } from "@domicile-desktop/sdk/desktop/desktop";
import { logger } from "@domicile-desktop/sdk/logger";
import type { SystemError } from "@domicile-desktop/sdk/system";
import { Bus } from "@domicile-desktop/sdk/system";

/** Something the user asked for that didn't happen. */
export type Failure = {
  /** What didn't happen, as the notification's title. */
  what: string;
  /** Why, as its text. */
  why: string;
};

/**
 * Notifies the user that what they pressed a key for didn't happen: nothing
 * else on screen would say so. It stays in the notification drawer.
 */
export const tellUser = async (
  { dbus }: Pick<Domicile, "dbus">,
  { what, why }: Failure,
): Promise<void> => {
  (
    await dbus.call({
      body: ["Domicile", 0, "dialog-error", what, why, [], {}, -1],
      bus: Bus.Session,
      destination: "org.freedesktop.Notifications",
      interface: "org.freedesktop.Notifications",
      member: "Notify",
      path: "/org/freedesktop/Notifications",
      signature: "susssasa{sv}i",
    })
  ).match({
    Err: (error: SystemError) => {
      log.error(`could not notify the user: ${what}`, error);
    },
    Ok: () => undefined,
  });
};

const log = logger("notices");
