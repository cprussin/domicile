// Reading a D-Bus object's properties: `Properties.GetAll`, the `v`s it
// answers with, and watching them, and the service that holds them, change.
// Kept out of `./dbus` so the engine's layer, which bundles that, doesn't take
// zod's schemas with it.

import type { Result } from "@cprussin/option-result";
import { Err, Ok } from "@cprussin/option-result";
import { z } from "zod";

import type {
  Bus,
  DbusMatch,
  DbusSignal,
  Listened,
  Listening,
  SystemError,
} from "../system";
import { ListenedKind, SystemErrorKind } from "../system";
import type { Dbus } from "./dbus";

/** A `v`, as `domicile_host::dbus_json` writes it, read as its value. */
export const variant = <T>(value: z.ZodType<T>) =>
  z.object({ value }).transform(({ value: held }) => held);

/** The object whose properties to read, and which of its interfaces. */
export type PropertiesOf = {
  bus: Bus;
  destination: string;
  path: string;
  interface: string;
};

/**
 * `org.freedesktop.DBus.Properties.GetAll` on `of`, parsed with `schema`.
 * Throws when the reply doesn't match it: a service that breaks its own
 * interface is a bug to hear about.
 */
export const allProperties = async <T extends NonNullable<unknown>>(
  dbus: Pick<Dbus, "call">,
  { interface: interfaceName, ...of }: PropertiesOf,
  schema: z.ZodType<T>,
): Promise<Result<T, SystemError>> =>
  (
    await dbus.call({
      ...of,
      body: [interfaceName],
      interface: "org.freedesktop.DBus.Properties",
      member: "GetAll",
      signature: "s",
    })
  ).map(({ body }) => z.tuple([schema]).parse(body)[0]);

/** An object's properties by name, each still a `v`. */
export type Properties = Readonly<
  Record<string, { signature: string; value: unknown }>
>;

/** {@link Properties}, for {@link allProperties}. */
export const propertiesSchema: z.ZodType<Properties> = z.record(
  z.string(),
  z.object({ signature: z.string(), value: z.unknown() }),
);

/** What {@link matchService} heard. */
export enum ServiceHeardKind {
  /** One of its signals. */
  Heard,
  /**
   * The service started, or the compositor restarted. Nothing in between was
   * heard: read again what the service told you.
   */
  Restarted,
  /** The service left the bus, so what it told you no longer holds. */
  Gone,
}

export const ServiceHeard = {
  Gone: (error: SystemError) => ({
    error,
    kind: ServiceHeardKind.Gone as const,
  }),
  Heard: (signal: DbusSignal) => ({
    kind: ServiceHeardKind.Heard as const,
    signal,
  }),
  Restarted: () => ({ kind: ServiceHeardKind.Restarted as const }),
};

export type ServiceHeard = ReturnType<
  (typeof ServiceHeard)[keyof typeof ServiceHeard]
>;

/**
 * `match`'s signals, and its sender leaving the bus and coming back, as a
 * service does that crashes or updates: no signal of its own says so.
 *
 * On {@link ServiceHeardKind.Gone}, don't call the service to find out more:
 * the bus would start again one the user stopped.
 */
export const matchService = async (
  dbus: Pick<Dbus, "match">,
  match: DbusMatch & { sender: string },
): Promise<Result<Listening<ServiceHeard>, SystemError>> => {
  const owners = await dbus.match({
    bus: match.bus,
    interface: BUS_DAEMON,
    member: "NameOwnerChanged",
    path: "/org/freedesktop/DBus",
    sender: BUS_DAEMON,
  });
  return owners.andThenAsync(async (heardOwners) => {
    const signals = await dbus.match(match);
    return signals.match({
      Err: (error) => {
        heardOwners.stop();
        return Err(error);
      },
      Ok: (heardSignals) => Ok(joined(heardOwners, heardSignals, match.sender)),
    });
  });
};

const BUS_DAEMON = "org.freedesktop.DBus";

/** Both matches as one, which ends as the first of them to end does. */
const joined = (
  owners: Listening<Listened<DbusSignal>>,
  signals: Listening<Listened<DbusSignal>>,
  service: string,
): Listening<ServiceHeard> => {
  const listening = { canceled: false, stopped: false };
  const stop = () => {
    if (!listening.stopped) {
      listening.stopped = true;
      owners.stop();
      signals.stop();
    }
  };
  const readers = [
    { heard: ownerHeard(service), reader: owners.items.getReader() },
    { heard: signalHeard, reader: signals.items.getReader() },
  ];
  return {
    ended: Promise.race([owners.ended, signals.ended]),
    items: new ReadableStream<ServiceHeard>({
      cancel: async (reason) => {
        listening.canceled = true;
        await Promise.all(readers.map(({ reader }) => reader.cancel(reason)));
      },
      start: (controller) => {
        Promise.all(
          readers.map(async ({ heard, reader }) => {
            for (
              let next = await reader.read();
              !next.done;
              next = await reader.read()
            ) {
              for (const item of heard(next.value)) {
                controller.enqueue(item);
              }
            }
            stop();
          }),
        ).then(
          () => {
            // A canceled stream is closed already, and closing it throws.
            if (!listening.canceled) {
              controller.close();
            }
          },
          (error: unknown) => {
            stop();
            controller.error(error);
          },
        );
      },
    }),
    stop,
  };
};

const signalHeard = (heard: Listened<DbusSignal>): ServiceHeard[] => {
  switch (heard.kind) {
    case ListenedKind.Heard: {
      return [ServiceHeard.Heard(heard.item)];
    }
    case ListenedKind.Missed: {
      return [ServiceHeard.Restarted()];
    }
  }
};

/** What one read of a service found, and which of its signals can change it. */
export type Reading<T extends NonNullable<unknown>> = {
  value: Result<T, SystemError>;
  matters: (signal: DbusSignal) => boolean;
};

/**
 * Calls `report` with what `read` finds now, and again after each signal that
 * matters to the last read and after the service or the compositor restarts,
 * until `listening` ends. Reports the error when the service stops, and doesn't
 * call it until it is back.
 *
 * One read runs at a time, and signals heard during it make one more. A read
 * that throws goes to `threw`, and the next signal reads again.
 */
export const rereadService = async <T extends NonNullable<unknown>>(
  listening: Listening<ServiceHeard>,
  read: () => Promise<Reading<T>>,
  report: (value: Result<T, SystemError>) => void,
  threw: (error: unknown) => void,
): Promise<void> => {
  const reader = listening.items.getReader();
  const reads = rereading(read, report, threw);
  for (let next = await reader.read(); !next.done; next = await reader.read()) {
    reads.hear(next.value);
  }
  await reads.settled();
};

/** `settled` resolves once no read is running. */
const rereading = <T extends NonNullable<unknown>>(
  read: () => Promise<Reading<T>>,
  report: (value: Result<T, SystemError>) => void,
  threw: (error: unknown) => void,
) => {
  const queued: ServiceHeard[] = [];
  // Until a read says what matters, any signal may.
  let matters: Reading<T>["matters"] = () => true;
  let reading: Promise<void> | undefined;
  const canChange = (heard: ServiceHeard) =>
    heard.kind === ServiceHeardKind.Restarted ||
    (heard.kind === ServiceHeardKind.Heard && matters(heard.signal));
  const run = async () => {
    do {
      queued.splice(0);
      try {
        const found = await read();
        matters = found.matters;
        report(found.value);
      } catch (error) {
        threw(error);
      }
      dropBeforeGone(queued, report);
    } while (queued.some(canChange));
    reading = undefined;
  };
  reading = run();
  return {
    hear: (heard: ServiceHeard) => {
      if (reading !== undefined) {
        queued.push(heard);
      } else if (heard.kind === ServiceHeardKind.Gone) {
        report(Err(heard.error));
      } else if (canChange(heard)) {
        reading = run();
      }
    },
    settled: () => reading,
  };
};

/** Reports the service gone if it left, and drops what was `heard` before. */
const dropBeforeGone = <T extends NonNullable<unknown>>(
  heard: ServiceHeard[],
  report: (value: Result<T, SystemError>) => void,
): void => {
  const gone = heard.findLast((item) => item.kind === ServiceHeardKind.Gone);
  if (gone !== undefined) {
    report(Err(gone.error));
    heard.splice(0, heard.lastIndexOf(gone) + 1);
  }
};

/** What a change of a name's owner says of `service`: nothing, of another's. */
const ownerHeard =
  (service: string) =>
  (heard: Listened<DbusSignal>): ServiceHeard[] => {
    switch (heard.kind) {
      case ListenedKind.Heard: {
        const [name, , owner] = nameOwnerChangedSchema.parse(heard.item.body);
        if (name !== service) {
          return [];
        } else if (owner === "") {
          return [
            ServiceHeard.Gone({
              kind: SystemErrorKind.Dbus,
              message: `${BUS_DAEMON}.Error.NameHasNoOwner: ${service} left the bus`,
            }),
          ];
        } else {
          return [ServiceHeard.Restarted()];
        }
      }
      // The service's own match misses with it, and says so.
      case ListenedKind.Missed: {
        return [];
      }
    }
  };

/** The name, its owner before and its owner now; an owner is empty for none. */
const nameOwnerChangedSchema = z.tuple([z.string(), z.string(), z.string()]);

const propertiesChangedSchema = z.tuple([
  z.string(),
  propertiesSchema,
  z.array(z.string()),
]);

/**
 * `of`'s properties now as the first item, then after each change to them:
 * the last read with each `PropertiesChanged` on `of`'s interface folded in.
 *
 * Listens before it reads, so no change is missed, and reads again after the
 * service or the compositor restarts. While the service is gone, the last
 * properties stand. `read` does each read, `GetAll` unless given: a service
 * that ties something to the caller's bus connection, such as a claim, needs
 * it made again for the new compositor before the read. A read cut off by the
 * compositor or the service going again waits for the restart after it; any
 * other failed read after a restart stops listening and fails the items.
 */
export const watchProperties = async (
  dbus: Pick<Dbus, "call" | "match">,
  of: PropertiesOf,
  read: () => Promise<Result<Properties, SystemError>> = () =>
    allProperties(dbus, of, propertiesSchema),
): Promise<Result<Listening<Properties>, SystemError>> =>
  (
    await matchService(dbus, {
      bus: of.bus,
      interface: "org.freedesktop.DBus.Properties",
      member: "PropertiesChanged",
      path: of.path,
      sender: of.destination,
    })
  ).andThenAsync(async (changes) =>
    (await read()).match({
      Err: (error) => {
        changes.stop();
        return Err(error);
      },
      Ok: (properties) =>
        Ok({
          ended: changes.ended,
          items: folded(changes, of.interface, properties, read),
          stop: changes.stop,
        }),
    }),
  );

/** Whether a call failed because the compositor or the service left meanwhile. */
const wentAgain = (error: SystemError): boolean =>
  error.kind === SystemErrorKind.CompositorGone ||
  (error.kind === SystemErrorKind.Dbus &&
    LEFT.some((name) => error.message.startsWith(name)));

/** What the bus answers for a service that isn't there, or left mid-call. */
const LEFT = ["NameHasNoOwner", "NoReply", "ServiceUnknown"].map(
  (name) => `${BUS_DAEMON}.Error.${name}`,
);

/**
 * Each set of properties `heard` leads to, starting from `properties`. A
 * stream of its own rather than a `TransformStream`, which needs `heard` to
 * come from the same streams implementation.
 */
const folded = (
  heard: Listening<ServiceHeard>,
  interfaceName: string,
  properties: Properties,
  read: () => Promise<Result<Properties, SystemError>>,
): ReadableStream<Properties> => {
  const reader = heard.items.getReader();
  const state = { current: properties };

  /** Whether `listened` settled this pull: it gave properties, or failed. */
  const settled = async (
    listened: ServiceHeard,
    controller: ReadableStreamDefaultController<Properties>,
  ): Promise<boolean> => {
    switch (listened.kind) {
      case ServiceHeardKind.Heard: {
        const [changedInterface, changed] = propertiesChangedSchema.parse(
          listened.signal.body,
        );
        if (changedInterface === interfaceName) {
          state.current = { ...state.current, ...changed };
          controller.enqueue(state.current);
          return true;
        } else {
          return false;
        }
      }
      case ServiceHeardKind.Gone: {
        return false;
      }
      case ServiceHeardKind.Restarted: {
        return (await read()).match({
          Err: (error) => {
            if (wentAgain(error)) {
              return false;
            } else {
              heard.stop();
              controller.error(error);
              return true;
            }
          },
          Ok: (reread) => {
            state.current = reread;
            controller.enqueue(state.current);
            return true;
          },
        });
      }
    }
  };

  /** Reads what was heard until it settles the pull, or closes. */
  const pull = async (
    controller: ReadableStreamDefaultController<Properties>,
  ): Promise<void> => {
    const next = await reader.read();
    if (next.done) {
      controller.close();
    } else if (!(await settled(next.value, controller))) {
      await pull(controller);
    }
  };

  return new ReadableStream<Properties>({
    cancel: (reason) => reader.cancel(reason),
    pull,
    start: (controller) => {
      controller.enqueue(state.current);
    },
  });
};
