// Miracast TVs, through the `domicile-miracast` service on the session bus.
// See docs/CASTING-TO-TVS.md.

import type { Result } from "@cprussin/option-result";
import { Err, Ok } from "@cprussin/option-result";
import { z } from "zod";
import type { CastBackend, CastTarget, ResumedCast, Sending } from "./cast";
import { CastMode } from "./cast";
import type { Dbus } from "./desktop/dbus";
import type { Session } from "./desktop/session";
import { watchAcrossLocks } from "./desktop/session";
import { logger } from "./logger";
import { eachOf } from "./streams";
import type { DbusSignal, Listened, Listening, SystemError } from "./system";
import { Bus, ListenedKind, WatchState } from "./system";

const log = logger("sdk");

const SERVICE = "com.domicile_desktop.Miracast";
const PATH = "/com/domicile_desktop/Miracast";
const INTERFACE = "com.domicile_desktop.Miracast1";

/**
 * The mode an extended desk takes on a Miracast TV: the service sends at
 * most 1080p30.
 */
const MIRACAST_MODE = { height: 1080, refreshMhz: 30_000, width: 1920 };

const SINKS = z.tuple([z.array(z.tuple([z.string(), z.string()]))]);
const CASTS = z.tuple([z.array(z.tuple([z.string(), z.string(), z.string()]))]);
const CAST = z.tuple([z.string()]);
const ENDED = z.tuple([z.string(), z.string()]);
/** The name, and its owner before and after. */
const NAME_OWNER_CHANGED = z.tuple([z.string(), z.string(), z.string()]);

/** What {@link miracastCast} needs of the desktop. */
export type MiracastDesktop = {
  readonly dbus: Pick<Dbus, "call" | "match">;
  readonly session: Pick<Session, "locked" | "on">;
};

/**
 * Miracast, as a backend: TVs over Wi-Fi Direct and the LAN. The service
 * starts on the first call; where it is not installed, no TV is listed. One
 * backend per desktop, so every bar's `Cast` item shares one watch.
 */
export const miracastCast = (domicile: MiracastDesktop): CastBackend => {
  const known = backends.get(domicile);
  if (known === undefined) {
    const made = backend(domicile);
    backends.set(domicile, made);
    return made;
  } else {
    return known;
  }
};

const backends = new WeakMap<MiracastDesktop, CastBackend>();

/** Every listener of one desktop's TVs, and the one watch they share. */
type Shared = {
  listeners: Set<(targets: readonly CastTarget[]) => void>;
  last: readonly CastTarget[] | undefined;
  stop: (() => void) | undefined;
};

/** What one watch listens to: the TVs' changes, and the bus's names. */
type SinksWatch = {
  changes: WatchState<Listened<DbusSignal>>;
  names: WatchState<Listened<DbusSignal>>;
};

const backend = (domicile: MiracastDesktop): CastBackend => {
  const shared: Shared = {
    last: undefined,
    listeners: new Set(),
    stop: undefined,
  };
  return {
    // D-Bus starts the service outside any app's scope, so the portal names
    // no app.
    appId: "",
    // The service takes its picture from the portal.
    capturesOutput: false,
    resume: (listener) => {
      const stop = watchAcrossLocks<readonly ResumedCast[]>(
        domicile,
        (onCasts) => {
          resumed(domicile).then(
            (found) => {
              found.match({
                // Refused while locked: asked again on unlock.
                Err: () => undefined,
                Ok: onCasts,
              });
            },
            (error: unknown) => {
              log.error("Failed to resume the Miracast casts", error);
            },
          );
          return () => undefined;
        },
      )((casts) => {
        // The first answer has every earlier page's cast; a later one would
        // have this page's.
        stop();
        for (const cast of casts) {
          listener(cast);
        }
      });
    },
    // The service sends the speakers' monitor with every picture.
    send: async (targetId, { silent }) =>
      silent
        ? Err("A Miracast TV plays the desk's sound: it cannot cast silently")
        : send(domicile, targetId),
    watchTargets: (listener) => {
      shared.listeners.add(listener);
      if (shared.stop === undefined) {
        shared.stop = watchAcrossLocks<readonly CastTarget[]>(
          domicile,
          (onTargets) => watchSinks(domicile, onTargets),
        )((targets) => {
          shared.last = targets;
          for (const each of shared.listeners) {
            each(targets);
          }
        });
      } else if (shared.last !== undefined) {
        listener(shared.last);
      }
      return () => {
        shared.listeners.delete(listener);
        if (shared.listeners.size === 0 && shared.stop !== undefined) {
          shared.stop();
          shared.stop = undefined;
          shared.last = undefined;
        }
      };
    },
  };
};

const call = (
  domicile: MiracastDesktop,
  member: string,
  args?: { signature: string; body: readonly unknown[] },
) =>
  domicile.dbus.call({
    bus: Bus.Session,
    destination: SERVICE,
    interface: INTERFACE,
    member,
    path: PATH,
    ...args,
  });

/** Names on the bus that come and go, the service's among them. */
const listenForNames = (domicile: MiracastDesktop) =>
  domicile.dbus.match({
    bus: Bus.Session,
    interface: "org.freedesktop.DBus",
    member: "NameOwnerChanged",
    path: "/org/freedesktop/DBus",
    sender: "org.freedesktop.DBus",
  });

const listen = (domicile: MiracastDesktop, member: string) =>
  domicile.dbus.match({
    bus: Bus.Session,
    interface: INTERFACE,
    member,
    path: PATH,
  });

const target = (id: string, name: string): CastTarget => ({
  id,
  mode: MIRACAST_MODE,
  name,
  unreachable: undefined,
});

/** The TVs the service lists now; none when it cannot be reached. */
const sinks = async (domicile: MiracastDesktop): Promise<CastTarget[]> =>
  (await call(domicile, "Sinks")).match({
    Err: () => [],
    Ok: ({ body }) => {
      const parsed = SINKS.safeParse(body);
      return parsed.success
        ? parsed.data[0].map(([id, name]) => target(id, name))
        : [];
    },
  });

/** Calls `listener` with the TVs now and on each change, until stopped. */
const watchSinks = (
  domicile: MiracastDesktop,
  listener: (targets: readonly CastTarget[]) => void,
): (() => void) => {
  const watch: SinksWatch = {
    changes: new WatchState(),
    names: new WatchState(),
  };
  followSinks(domicile, watch, listener).catch((error: unknown) => {
    log.error("Failed to watch the Miracast TVs", error);
  });
  return () => {
    watch.changes.stop();
    watch.names.stop();
  };
};

/**
 * Tells `listener` the TVs now, after each `SinksChanged`, and when the
 * service stops or starts. Asking after it stopped starts it again.
 */
const followSinks = async (
  domicile: MiracastDesktop,
  watch: SinksWatch,
  listener: (targets: readonly CastTarget[]) => void,
): Promise<void> => {
  const asked = { count: 0 };
  const tell = async () => {
    asked.count += 1;
    const mine = asked.count;
    const listed = await sinks(domicile);
    // An answer that a later question overtook is out of date.
    if (!watch.changes.stopped && mine === asked.count) {
      listener(listed);
    }
  };
  const [changes, names] = await Promise.all([
    listen(domicile, "SinksChanged"),
    listenForNames(domicile),
  ]);
  const heard = [
    tellOnEach(changes, watch.changes, tell, () => true),
    tellOnEach(names, watch.names, tell, isTheService),
  ];
  await tell();
  await Promise.all(heard);
};

/** Calls `tell` after each signal `matters` picks, until `watch` stops. */
const tellOnEach = (
  matched: Result<Listening<Listened<DbusSignal>>, SystemError>,
  watch: WatchState<Listened<DbusSignal>>,
  tell: () => Promise<void>,
  matters: (heard: Listened<DbusSignal>) => boolean,
): Promise<void> =>
  matched.match({
    Err: () => Promise.resolve(),
    Ok: async (listening) => {
      watch.listen(listening);
      await eachOf(listening.items, (heard) => {
        if (matters(heard)) {
          void tell();
        }
      });
    },
  });

/**
 * Whether the service's own name changed hands. A compositor restart, which
 * `SinksChanged`'s match hears of too, is left to that.
 */
const isTheService = (heard: Listened<DbusSignal>): boolean =>
  heard.kind === ListenedKind.Heard &&
  NAME_OWNER_CHANGED.parse(heard.item.body)[0] === SERVICE;

/** Whether the service stopped, rather than started. */
const isTheServiceStopping = (heard: Listened<DbusSignal>): boolean =>
  heard.kind === ListenedKind.Heard &&
  isTheService(heard) &&
  NAME_OWNER_CHANGED.parse(heard.item.body)[1] !== "";

/** The service's `Started` and `Ended`, and its name, heard for one cast. */
type CastSignals = {
  started: Listening<Listened<DbusSignal>>;
  ended: Listening<Listened<DbusSignal>>;
  names: Listening<Listened<DbusSignal>>;
};

const UNAVAILABLE = "Miracast isn't available on this computer";

/**
 * Why a call failed, in words to show: a D-Bus error's message without its
 * name, or that the service is not installed.
 */
const reason = ({ message }: SystemError): string =>
  message.startsWith("org.freedesktop.DBus.Error.ServiceUnknown")
    ? UNAVAILABLE
    : message.replace(/^[\w.]+: /, "");

/** Listens for a cast's signals, before the cast, so none is missed. */
const castSignals = async (
  domicile: MiracastDesktop,
): Promise<Result<CastSignals, string>> => {
  const matched = await Promise.all([
    listen(domicile, "Started"),
    listen(domicile, "Ended"),
    listenForNames(domicile),
  ]);
  const [started, ended, names] = matched;
  return started
    .andThen((started) =>
      ended.andThen((ended) =>
        names.map((names): CastSignals => ({ ended, names, started })),
      ),
    )
    .mapErr(() => {
      for (const each of matched) {
        each.match({
          Err: () => undefined,
          Ok: (listening) => {
            listening.stop();
          },
        });
      }
      return UNAVAILABLE;
    });
};

/**
 * Starts a cast: resolves once the TV plays, or with why it never did.
 * `Ended` for the cast, or the service stopping, settles
 * {@link Sending.ended}.
 */
const send = async (
  domicile: MiracastDesktop,
  targetId: string,
): Promise<Result<Sending, string>> =>
  (await castSignals(domicile)).andThenAsync(async (signals) =>
    (await call(domicile, "Cast", { body: [targetId], signature: "s" }))
      .mapErr(reason)
      .andThen(({ body }) => {
        const parsed = CAST.safeParse(body);
        return parsed.success
          ? Ok<string, string>(parsed.data[0])
          : Err<string, string>(UNAVAILABLE);
      })
      .match({
        Err: (why) => {
          signals.started.stop();
          signals.ended.stop();
          signals.names.stop();
          return Promise.resolve(Err<Sending, string>(why));
        },
        Ok: (id) => playing(domicile, signals, id),
      }),
  );

/** The casts the service runs now, or why it did not say. */
const running = async (
  domicile: MiracastDesktop,
): Promise<Result<z.infer<typeof CASTS>[0], string>> =>
  (await call(domicile, "Casts"))
    .mapErr(reason)
    .map(({ body }) => CASTS.parse(body)[0]);

/** The casts the service runs, for a page that started none of them. */
const resumed = async (
  domicile: MiracastDesktop,
): Promise<Result<readonly ResumedCast[], string>> =>
  (await running(domicile)).andThenAsync(async (casts) => {
    const each = await Promise.all(
      casts.map(async ([id, targetId, name]) =>
        (await castSignals(domicile)).andThenAsync(async (signals) => {
          signals.started.stop();
          const { ended, stop } = ending(domicile, signals, id);
          // Asked again: its `Ended` may have come before it was listened for.
          return (await running(domicile)).map((now): ResumedCast[] => {
            if (now.some(([still]) => still === id)) {
              return [
                {
                  // An extending cast ends with its page's monitor.
                  mode: CastMode.Pick,
                  sending: { ended: ended.then(() => undefined), stop },
                  silent: false,
                  target: target(targetId, name),
                },
              ];
            } else {
              signals.ended.stop();
              signals.names.stop();
              return [];
            }
          });
        }),
      ),
    );
    return each.reduce<Result<readonly ResumedCast[], string>>(
      (all, some) =>
        all.andThen((all) => some.map((some) => [...all, ...some])),
      Ok([]),
    );
  });

/** Cast `id`, once the TV plays it. */
const playing = async (
  domicile: MiracastDesktop,
  signals: CastSignals,
  id: string,
): Promise<Result<Sending, string>> => {
  const { ended, stop } = ending(domicile, signals, id);
  const outcome = await Promise.race([
    first(signals.started, (heard) => isStartOf(heard, id)).then(() =>
      Ok<"started", string>("started"),
    ),
    ended.then((reason) =>
      Err<"started", string>(reason || "The TV stopped the cast"),
    ),
  ]);
  signals.started.stop();
  return outcome.map(() => ({
    ended: ended.then(() => undefined),
    stop,
  }));
};

/** What stops cast `id`, and why it ended, once it has. */
const ending = (
  domicile: MiracastDesktop,
  signals: Pick<CastSignals, "ended" | "names">,
  id: string,
): { ended: Promise<string>; stop: () => void } => {
  const stop = () => {
    call(domicile, "Stop", { body: [id], signature: "s" }).catch(
      (error: unknown) => {
        log.error("Failed to stop a Miracast cast", error);
      },
    );
  };
  const ended = Promise.race([
    endOf(signals.ended, id, stop),
    // A service that stopped sends no `Ended`.
    first(signals.names, isTheServiceStopping).then(
      () => "The Miracast service stopped",
    ),
  ]).finally(() => {
    signals.ended.stop();
    signals.names.stop();
  });
  return { ended, stop };
};

/** Whether `heard` is `Started` for the cast `id`. */
const isStartOf = (heard: Listened<DbusSignal>, id: string): boolean =>
  heard.kind === ListenedKind.Heard &&
  CAST.safeParse(heard.item.body).data?.[0] === id;

/** Settles at the first signal `matters` picks. */
const first = async (
  listening: Listening<Listened<DbusSignal>>,
  matters: (heard: Listened<DbusSignal>) => boolean,
): Promise<void> => {
  const reader = listening.items.getReader();
  for (let next = await reader.read(); !next.done; next = await reader.read()) {
    if (matters(next.value)) {
      return;
    }
  }
  return new Promise(() => {
    /* never: the listening stopped */
  });
};

/**
 * The reason `Ended` gives for `id`; empty when it ended as asked.
 *
 * A compositor restart ends the cast with `stop`: its picture came from the
 * compositor that exited, and an `Ended` sent in between was missed.
 */
const endOf = async (
  listening: Listening<Listened<DbusSignal>>,
  id: string,
  stop: () => void,
): Promise<string> => {
  const reader = listening.items.getReader();
  for (let next = await reader.read(); !next.done; next = await reader.read()) {
    switch (next.value.kind) {
      case ListenedKind.Heard: {
        const parsed = ENDED.safeParse(next.value.item.body);
        if (parsed.data?.[0] === id) {
          return parsed.data[1];
        }
        break;
      }
      case ListenedKind.Missed: {
        stop();
        return "";
      }
    }
  }
  return "";
};
