import { describe, expect, it } from "bun:test";
import type { Result } from "@cprussin/option-result";
import { Err, Ok } from "@cprussin/option-result";
import type {
  DbusBody,
  DbusCall,
  DbusSignal,
  Listening,
  SystemError,
} from "@domicile-desktop/sdk/system";
import { Listened, SystemErrorKind } from "@domicile-desktop/sdk/system";
import { spyOnConsoleError } from "@domicile-desktop/test-support/console-error";
import { waitFor } from "@testing-library/react";

import type { Drive } from "./drives";
import { isBusy, systemDrives } from "./drives";

const UDISKS = "org.freedesktop.UDisks2";
const STICK = "/org/freedesktop/UDisks2/drives/Stick";
const DISK = "/org/freedesktop/UDisks2/drives/Disk";
const at = (name: string) => `/org/freedesktop/UDisks2/block_devices/${name}`;

const v = (signature: string, value: unknown) => ({ signature, value });

const block = (
  drive: string,
  path: string | undefined,
  over: Record<string, unknown> = {},
) => ({
  [`${UDISKS}.Block`]: {
    Drive: v("o", drive),
    HintIgnore: v("b", false),
    HintSystem: v("b", drive === DISK),
    IdLabel: v("s", ""),
    Size: v("t", 32_000_000_000),
    ...over,
  },
  [`${UDISKS}.Filesystem`]: {
    MountPoints: v(
      "aay",
      path === undefined ? [] : [[...new TextEncoder().encode(path), 0]],
    ),
  },
});

const drive = (out: boolean) => ({
  [`${UDISKS}.Drive`]: {
    CanPowerOff: v("b", out),
    Ejectable: v("b", false),
    Removable: v("b", out),
  },
});

const OBJECTS = {
  [at("sda")]: { [`${UDISKS}.PartitionTable`]: {} },
  [at("sda1")]: block(STICK, "/run/media/me/Backup", {
    IdLabel: v("s", "Backup"),
  }),
  [at("sda2")]: block(STICK, undefined),
  [at("nvme0n1p1")]: block(DISK, "/boot"),
  [at("nvme0n1p2")]: block(DISK, "/mnt/games", { IdLabel: v("s", "Games") }),
  [STICK]: drive(true),
  [DISK]: drive(false),
};

type Answer = (call: DbusCall) => Result<DbusBody, SystemError>;

const managed: Answer = () =>
  Ok({ body: [OBJECTS], signature: "a{oa{sa{sv}}}" });

const bus = (answer: Answer = managed) => {
  const calls: string[] = [];
  let hear: (signal: Listened<DbusSignal>) => void = () => undefined;
  return {
    calls,
    dbus: {
      call: (call: DbusCall) => {
        calls.push(`${call.member} ${call.path}`);
        return Promise.resolve(answer(call));
      },
      match: () =>
        Promise.resolve(
          Ok<Listening<Listened<DbusSignal>>, SystemError>({
            ended:
              Promise.withResolvers<Result<"stopped", SystemError>>().promise,
            items: new ReadableStream<Listened<DbusSignal>>({
              start: (controller) => {
                hear = (signal) => {
                  controller.enqueue(signal);
                };
              },
            }),
            stop: () => undefined,
          }),
        ),
    },
    hear: () => {
      hear(Listened.Missed());
    },
  };
};

const refused = (name: string): Result<DbusBody, SystemError> =>
  Err({ kind: SystemErrorKind.Dbus, message: `${name}: no` });

const BACKUP: Drive = {
  hardware: STICK,
  id: at("sda1"),
  name: "Backup",
  path: "/run/media/me/Backup",
};

describe(systemDrives, () => {
  it("tells what is plugged in or mounted to browse, again at each change", async () => {
    const { dbus, hear } = bus();
    const told: (readonly Drive[])[] = [];
    const stop = systemDrives(dbus).watch((drives) => told.push(drives));
    await waitFor(() => {
      expect(told).toHaveLength(1);
    });
    expect(told[0]).toEqual([
      {
        hardware: STICK,
        id: at("sda2"),
        name: "32 GB drive",
        path: undefined,
      },
      BACKUP,
      {
        hardware: undefined,
        id: at("nvme0n1p2"),
        name: "Games",
        path: "/mnt/games",
      },
    ]);
    hear();
    await waitFor(() => {
      expect(told).toHaveLength(2);
    });
    stop();
  });

  it("has none, and says nothing, without UDisks", async () => {
    const consoleError = spyOnConsoleError();
    const { calls, dbus } = bus(() =>
      refused("org.freedesktop.DBus.Error.ServiceUnknown"),
    );
    systemDrives(dbus).watch(() => {
      throw new Error("told of drives");
    });
    await waitFor(() => {
      expect(calls).toHaveLength(1);
    });
    await Promise.resolve();
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("mounts one, and gives where", async () => {
    const { calls, dbus } = bus(() =>
      Ok({ body: ["/run/media/me/New"], signature: "s" }),
    );
    expect(await systemDrives(dbus).mount(BACKUP)).toBe("/run/media/me/New");
    expect(calls).toEqual([`Mount ${at("sda1")}`]);
  });

  it("unmounts all that is on it, then turns it off", async () => {
    const { calls, dbus } = bus((call) =>
      call.member === "GetManagedObjects"
        ? managed(call)
        : Ok({ body: [], signature: "" }),
    );
    await systemDrives(dbus).eject(BACKUP);
    expect(calls.slice(1)).toEqual([
      `Unmount ${at("sda1")}`,
      `PowerOff ${STICK}`,
    ]);
  });

  it("tells one in use from another failure", async () => {
    const { dbus } = bus((call) =>
      call.member === "GetManagedObjects"
        ? managed(call)
        : refused(`${UDISKS}.Error.DeviceBusy`),
    );
    const error = await systemDrives(dbus)
      .eject(BACKUP)
      .catch((refusal: unknown) => refusal);
    expect(isBusy(error)).toBe(true);
    expect(isBusy(new Error("other"))).toBe(false);
  });
});
