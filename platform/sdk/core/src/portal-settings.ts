// The compositor's Settings portal backend over D-Bus: reading a namespace,
// and following `SettingChanged`. `icon-theme.ts` and `portal-appearance.ts`
// read it. See "Settings" in docs/PORTALS.md.

import type { Option, Result } from "@cprussin/option-result";
import { Err, None, Some } from "@cprussin/option-result";
import { z } from "zod";
import type { Dbus } from "./desktop/dbus";
import { logger } from "./logger";
import type { DbusBody, DbusSignal, Listened, SystemError } from "./system";
import { Bus, ListenedKind, WatchState } from "./system";

const log = logger("sdk");

const DESTINATION = "org.freedesktop.impl.portal.desktop.domicile";
const PATH = "/org/freedesktop/portal/desktop";
const SETTINGS = "org.freedesktop.impl.portal.Settings";

/** The calls a watch of the portal makes. */
export type PortalSettingsDesktop = {
  readonly dbus: Pick<Dbus, "call" | "match">;
};

/**
 * What one `SettingChanged` makes of the followed value: `None` for a key the
 * watch does not follow. `last` is the value last reported, if any read has
 * worked. Take the new value from the signal where you can: a locked desktop
 * still sends signals, and refuses reads.
 */
export type SettingChange<T extends object> = (
  namespace: string,
  key: string,
  value: unknown,
  last: Option<T>,
) => Option<Promise<Result<T, SystemError>>>;

/** `ReadAll` of `namespace`, an `a{sa{sv}}` the caller parses. */
export const readPortalNamespace = (
  domicile: { readonly dbus: Pick<Dbus, "call"> },
  namespace: string,
): Promise<Result<DbusBody, SystemError>> =>
  domicile.dbus.call({
    body: [[namespace]],
    bus: Bus.Session,
    destination: DESTINATION,
    interface: SETTINGS,
    member: "ReadAll",
    path: PATH,
    signature: "as",
  });

/**
 * Calls `listener` with `read()` now, with what `changed` makes of each
 * `SettingChanged`, and with `read()` again after a compositor restart, until
 * the returned function is called. A watch the desktop refuses is reported as
 * an `Err`, and the value is still read once. `what` names it in the log line
 * for a watch that breaks.
 */
export const watchPortalSettings = <T extends object>(
  domicile: PortalSettingsDesktop,
  what: string,
  read: () => Promise<Result<T, SystemError>>,
  changed: SettingChange<T>,
  listener: (value: Result<T, SystemError>) => void,
): (() => void) => {
  const watch = new WatchState<Listened<DbusSignal>>();
  const known: { last: Option<T> } = { last: None() };
  const report = (value: Result<T, SystemError>) => {
    known.last = value.match({
      Err: () => known.last,
      Ok: (read) => Some(read),
    });
    if (!watch.stopped) {
      listener(value);
    }
  };
  follow(
    domicile,
    watch,
    read,
    (namespace, key, value) => changed(namespace, key, value, known.last),
    report,
  ).catch((error: unknown) => {
    log.error(`Failed to watch ${what}`, error);
  });
  return () => {
    watch.stop();
  };
};

/** A {@link SettingChange} that has the last value. */
type BoundChange<T extends object> = (
  namespace: string,
  key: string,
  value: unknown,
) => ReturnType<SettingChange<T>>;

/**
 * Listen, read, then report each change `changed` follows. Read again after
 * a compositor restart.
 */
const follow = async <T extends object>(
  domicile: PortalSettingsDesktop,
  watch: WatchState<Listened<DbusSignal>>,
  read: () => Promise<Result<T, SystemError>>,
  changed: BoundChange<T>,
  report: (value: Result<T, SystemError>) => void,
): Promise<void> => {
  // Listen before reading, so a change between the two is not missed.
  const matched = await domicile.dbus.match({
    bus: Bus.Session,
    interface: SETTINGS,
    member: "SettingChanged",
    path: PATH,
    sender: DESTINATION,
  });
  await matched.match({
    Err: async (error) => {
      report(Err(error));
      report(await read());
    },
    Ok: async (listening) => {
      watch.listen(listening);
      report(await read());
      const reader = listening.items.getReader();
      for (
        let next = await reader.read();
        !next.done;
        next = await reader.read()
      ) {
        switch (next.value.kind) {
          case ListenedKind.Heard: {
            await reportChange(next.value.item, changed, report);
            break;
          }
          case ListenedKind.Missed: {
            report(await read());
            break;
          }
        }
      }
      (await listening.ended).match({
        Err: (error) => {
          report(Err(error));
        },
        Ok: () => {
          /* stopped by the caller */
        },
      });
    },
  });
};

/** Reports what `changed` makes of `signal`, if it follows the key. */
const reportChange = async <T extends object>(
  signal: DbusSignal,
  changed: BoundChange<T>,
  report: (value: Result<T, SystemError>) => void,
): Promise<void> => {
  const [namespace, key, { value }] = settingChangedSchema.parse(signal.body);
  await changed(namespace, key, value).match({
    None: () => Promise.resolve(),
    Some: async (next) => {
      report(await next);
    },
  });
};

/** `SettingChanged`'s `ssv`. The value's type depends on the key. */
const settingChangedSchema = z.tuple([
  z.string(),
  z.string(),
  z.object({ value: z.unknown() }),
]);
