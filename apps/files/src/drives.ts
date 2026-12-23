// USB sticks and the other drives a user plugs in, from UDisks on the system
// bus. Without UDisks there are none.

import type { Result } from "@cprussin/option-result";
import type { Dbus } from "@domicile-desktop/sdk/desktop/dbus";
import { variant } from "@domicile-desktop/sdk/desktop/dbus-properties";
import type {
  DbusCall,
  DbusSignal,
  Listened,
  Listening,
  SystemError,
} from "@domicile-desktop/sdk/system";
import { Bus, SystemErrorKind, WatchState } from "@domicile-desktop/sdk/system";
import { byteSize } from "@domicile-desktop/sdk-component-library/byte-size";
import { z } from "zod";

const SERVICE = "org.freedesktop.UDisks2";
const BLOCK = `${SERVICE}.Block`;
const DRIVE = `${SERVICE}.Drive`;
const FILESYSTEM = `${SERVICE}.Filesystem`;

/** Where the drives a system mounts by itself are the user's to browse. */
const BROWSED = ["/media/", "/mnt/", "/run/media/"];

/** A drive's file system: a stick with two is two of these. */
export type Drive = {
  /** The object it is on the bus. */
  id: string;
  /** What it is taken out by, if it can be. */
  hardware: string | undefined;
  name: string;
  /** The folder it is at, once mounted. */
  path: string | undefined;
};

export type Drives = {
  /** Makes everything on `drive`'s hardware safe to unplug. */
  eject: (drive: Drive) => Promise<void>;
  /** Mounts `drive`, and gives the folder it is at. */
  mount: (drive: Drive) => Promise<string>;
  /** Hears the drives now and after each change, until stopped. */
  watch: (onDrives: (drives: readonly Drive[]) => void) => () => void;
};

export const systemDrives = (dbus: Pick<Dbus, "call" | "match">): Drives => {
  const read = async () => objectsOf(await dbus.call(MANAGED));
  return {
    eject: async ({ hardware, name }) => {
      if (hardware === undefined) {
        throw new Error(`${name} can't be taken out`);
      } else {
        const objects = await read();
        for (const { id, path } of drivesIn(objects)) {
          if (path !== undefined && objects[id]?.[BLOCK]?.Drive === hardware) {
            answered(await dbus.call(asking(id, FILESYSTEM, "Unmount")));
          }
        }
        const { CanPowerOff: off, Ejectable: ejects } =
          objects[hardware]?.[DRIVE] ?? {};
        if (off === true || ejects === true) {
          answered(
            await dbus.call(
              asking(hardware, DRIVE, off === true ? "PowerOff" : "Eject"),
            ),
          );
        }
      }
    },
    mount: async ({ id }) =>
      z
        .tuple([z.string()])
        .parse(
          answered(await dbus.call(asking(id, FILESYSTEM, "Mount"))).body,
        )[0],
    watch: (onDrives) => {
      const watch = new WatchState<Listened<DbusSignal>>();
      const tell = async () => {
        const drives = drivesIn(await read());
        if (!watch.stopped) {
          onDrives(drives);
        }
      };
      const follow = async () => {
        const listening = answered(
          await dbus.match({ bus: Bus.System, sender: SERVICE }),
        );
        watch.listen(listening);
        await tell();
        await eachOf(listening, tell);
      };
      follow().catch((error: unknown) => {
        if (!isMissing(error)) {
          // biome-ignore lint/suspicious/noConsole: the sidebar leaves out the drives; say why
          console.error("cannot follow the drives", error);
        }
      });
      return () => {
        watch.stop();
      };
    },
  };
};

/** Why a call was refused, by the name the service gives it. */
class CallError extends Error {
  constructor(readonly refused: SystemError) {
    super(refused.message);
  }
}

/** Whether `error` says that no UDisks runs here. */
const isMissing = (error: unknown): boolean =>
  error instanceof CallError &&
  error.refused.kind === SystemErrorKind.Dbus &&
  error.message.startsWith("org.freedesktop.DBus.Error.ServiceUnknown");

/** Whether `error` says that something on the drive is open. */
export const isBusy = (error: unknown): boolean =>
  error instanceof CallError &&
  error.message.startsWith(`${SERVICE}.Error.DeviceBusy`);

const answered = <T extends NonNullable<unknown>>(
  reply: Result<T, SystemError>,
): T =>
  reply.match({
    Err: (error) => {
      throw new CallError(error);
    },
    Ok: (value) => value,
  });

const eachOf = async (
  { items }: Listening<Listened<DbusSignal>>,
  act: () => Promise<void>,
): Promise<void> => {
  const reader = items.getReader();
  for (let next = await reader.read(); !next.done; next = await reader.read()) {
    await act();
  }
};

const MANAGED: DbusCall = {
  bus: Bus.System,
  destination: SERVICE,
  interface: "org.freedesktop.DBus.ObjectManager",
  member: "GetManagedObjects",
  path: "/org/freedesktop/UDisks2",
};

/** A call with no options. */
const asking = (path: string, iface: string, member: string): DbusCall => ({
  body: [{}],
  bus: Bus.System,
  destination: SERVICE,
  interface: iface,
  member,
  path,
  signature: "a{sv}",
});

/** The bytes of a path, ended by a zero. */
const pathSchema = z
  .array(z.number())
  .transform((bytes) =>
    new TextDecoder().decode(
      new Uint8Array(bytes.filter((byte) => byte !== 0)),
    ),
  );

const objectsSchema = z.record(
  z.string(),
  z.object({
    [BLOCK]: z
      .object({
        Drive: variant(z.string()),
        HintIgnore: variant(z.boolean()),
        HintSystem: variant(z.boolean()),
        IdLabel: variant(z.string()),
        Size: variant(z.number()),
      })
      .optional(),
    [DRIVE]: z
      .object({
        CanPowerOff: variant(z.boolean()),
        Ejectable: variant(z.boolean()),
        Removable: variant(z.boolean()),
      })
      .optional(),
    [FILESYSTEM]: z
      .object({ MountPoints: variant(z.array(pathSchema)) })
      .optional(),
  }),
);

type Objects = z.output<typeof objectsSchema>;

const objectsOf = (
  reply: Result<{ body: readonly unknown[] }, SystemError>,
): Objects => z.tuple([objectsSchema]).parse(answered(reply).body)[0];

/** The drives in `objects` the user would look for, by name. */
const drivesIn = (objects: Objects): readonly Drive[] =>
  Object.entries(objects)
    .flatMap(([id, held]) => {
      const { [BLOCK]: block, [FILESYSTEM]: filesystem } = held;
      if (block === undefined || filesystem === undefined) {
        return [];
      } else {
        const path = filesystem.MountPoints[0];
        const shown = block.HintSystem
          ? BROWSED.some((folder) => path?.startsWith(folder) === true)
          : !block.HintIgnore;
        const drive = objects[block.Drive]?.[DRIVE];
        return shown
          ? [
              {
                hardware:
                  drive !== undefined &&
                  (drive.CanPowerOff || drive.Ejectable || drive.Removable)
                    ? block.Drive
                    : undefined,
                id,
                name:
                  block.IdLabel === ""
                    ? `${byteSize(block.Size)} drive`
                    : block.IdLabel,
                path,
              },
            ]
          : [];
      }
    })
    .toSorted((one, other) => one.name.localeCompare(other.name));
