import { describe, expect, it } from "bun:test";
import type { Result } from "@cprussin/option-result";
import { Err, Ok } from "@cprussin/option-result";

import type { Appearance } from "./desktop/appearance";
import {
  readPortalAppearance,
  watchPortalAppearance,
} from "./portal-appearance";
import type {
  DbusBody,
  DbusCall,
  DbusMatch,
  DbusSignal,
  Listening,
  SystemError,
} from "./system";
import { Bus, Listened, SystemErrorKind } from "./system";

/** What the config sets, as the portal serves it. */
type Served = {
  accent: readonly [number, number, number];
  contrast: 0 | 1;
  reducedMotion: 0 | 1;
};

/** The config with nothing set. */
const UNSET: Served = { accent: [-1, -1, -1], contrast: 0, reducedMotion: 0 };

/** `ReadAll`'s answer for `served`. */
const readAll = (served: Served): Result<DbusBody, SystemError> =>
  Ok({
    body: [
      {
        "org.freedesktop.appearance": {
          "accent-color": { signature: "(ddd)", value: served.accent },
          "color-scheme": { signature: "u", value: 1 },
          contrast: { signature: "u", value: served.contrast },
          "reduced-motion": { signature: "u", value: served.reducedMotion },
        },
      },
    ],
    signature: "a{sa{sv}}",
  });

/** A desktop whose Settings portal answers `ReadAll` with `answer`. */
const answering = (answer: Result<DbusBody, SystemError>) => {
  const calls: DbusCall[] = [];
  return {
    calls,
    system: {
      dbus: {
        call: (call: DbusCall) => {
          calls.push(call);
          return Promise.resolve(answer);
        },
      },
    },
  };
};

describe("readPortalAppearance", () => {
  it("reads the accent, contrast and motion from the compositor's Settings portal", async () => {
    const { calls, system } = answering(
      readAll({
        accent: [0x35 / 255, 0x84 / 255, 0xe4 / 255],
        contrast: 1,
        reducedMotion: 1,
      }),
    );

    expect(await readPortalAppearance(system)).toStrictEqual(
      Ok({ accentColor: "#3584e4", highContrast: true, reducedMotion: true }),
    );
    expect(calls).toStrictEqual([
      {
        body: [["org.freedesktop.appearance"]],
        bus: Bus.Session,
        destination: "org.freedesktop.impl.portal.desktop.domicile",
        interface: "org.freedesktop.impl.portal.Settings",
        member: "ReadAll",
        path: "/org/freedesktop/portal/desktop",
        signature: "as",
      },
    ]);
  });

  it("reads no accent where the config sets none", async () => {
    const { system } = answering(readAll(UNSET));

    expect(await readPortalAppearance(system)).toStrictEqual(
      Ok({
        accentColor: undefined,
        highContrast: false,
        reducedMotion: false,
      }),
    );
  });

  it("fails when the portal does", async () => {
    const failure = { kind: SystemErrorKind.Dbus, message: "no portal" };
    const { system } = answering(Err(failure));

    expect(await readPortalAppearance(system)).toStrictEqual(Err(failure));
  });
});

/** A `SettingChanged` signal from the compositor's Settings portal. */
const changed = (
  namespace: string,
  key: string,
  value: unknown,
): DbusSignal => ({
  body: [namespace, key, { signature: "u", value }],
  interface: "org.freedesktop.impl.portal.Settings",
  member: "SettingChanged",
  path: "/org/freedesktop/portal/desktop",
  sender: ":1.7",
  signature: "ssv",
});

/** The refusal a locked desktop answers an app's calls with. */
const LOCKED: Result<DbusBody, SystemError> = Err({
  kind: SystemErrorKind.Locked,
  message: "the desktop is locked",
});

/**
 * A portal that answers the first read with `first` and each read after it
 * with `then`, and whose signals the test sends.
 */
const portal = (
  first: Result<DbusBody, SystemError>,
  then: Result<DbusBody, SystemError>,
) => {
  const reads = { count: 0 };
  const matches: DbusMatch[] = [];
  const signals =
    Promise.withResolvers<
      ReadableStreamDefaultController<Listened<DbusSignal>>
    >();
  const items = new ReadableStream<Listened<DbusSignal>>({
    start: (controller) => {
      signals.resolve(controller);
    },
  });
  const state = { stopped: false };
  return {
    matches,
    send: async (signal: DbusSignal) => {
      (await signals.promise).enqueue(Listened.Heard(signal));
    },
    state,
    system: {
      dbus: {
        call: () => {
          reads.count += 1;
          return Promise.resolve(reads.count === 1 ? first : then);
        },
        match: (match: DbusMatch) => {
          matches.push(match);
          return Promise.resolve(
            Ok<Listening<Listened<DbusSignal>>, SystemError>({
              ended: new Promise(() => {
                /* never ends on its own */
              }),
              items,
              stop: () => {
                state.stopped = true;
              },
            }),
          );
        },
      },
    },
  };
};

/** The next `count` appearances `watchPortalAppearance` reports. */
const reports = (
  system: ReturnType<typeof portal>["system"],
  count: number,
) => {
  const heard: Result<Appearance, SystemError>[] = [];
  const done = Promise.withResolvers<Result<Appearance, SystemError>[]>();
  const stop = watchPortalAppearance(system, (appearance) => {
    heard.push(appearance);
    if (heard.length === count) {
      done.resolve(heard);
    }
  });
  return { heard: done.promise, stop };
};

describe("watchPortalAppearance", () => {
  it("reads the appearance, then takes each change from its signal, as a locked desktop refuses reads", async () => {
    const bus = portal(readAll(UNSET), LOCKED);
    const { heard } = reports(bus.system, 4);

    await bus.send(
      changed("org.gnome.desktop.interface", "icon-theme", "Adwaita"),
    );
    await bus.send(
      changed("org.freedesktop.appearance", "accent-color", [0, 1, 0]),
    );
    await bus.send(changed("org.freedesktop.appearance", "contrast", 1));
    await bus.send(changed("org.freedesktop.appearance", "reduced-motion", 1));

    expect(await heard).toStrictEqual([
      Ok({ accentColor: undefined, highContrast: false, reducedMotion: false }),
      Ok({ accentColor: "#00ff00", highContrast: false, reducedMotion: false }),
      Ok({ accentColor: "#00ff00", highContrast: true, reducedMotion: false }),
      Ok({ accentColor: "#00ff00", highContrast: true, reducedMotion: true }),
    ]);
    expect(bus.matches).toStrictEqual([
      {
        bus: Bus.Session,
        interface: "org.freedesktop.impl.portal.Settings",
        member: "SettingChanged",
        path: "/org/freedesktop/portal/desktop",
        sender: "org.freedesktop.impl.portal.desktop.domicile",
      },
    ]);
  });

  it("reads again on a change when no read has worked yet", async () => {
    const bus = portal(LOCKED, readAll({ ...UNSET, contrast: 1 }));
    const { heard } = reports(bus.system, 2);

    await bus.send(changed("org.freedesktop.appearance", "contrast", 1));

    expect(await heard).toStrictEqual([
      Err({ kind: SystemErrorKind.Locked, message: "the desktop is locked" }),
      Ok({ accentColor: undefined, highContrast: true, reducedMotion: false }),
    ]);
  });

  it("stops following when stopped", async () => {
    const bus = portal(readAll(UNSET), readAll(UNSET));
    const { heard, stop } = reports(bus.system, 1);
    await heard;

    stop();

    expect(bus.state.stopped).toBe(true);
  });
});
