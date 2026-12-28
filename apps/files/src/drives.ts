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
const ENCRYPTED = `${SERVICE}.Encrypted`;
const FILESYSTEM = `${SERVICE}.Filesystem`;

/** Where the drives a system mounts by itself are the user's to browse. */
const BROWSED = ["/media/", "/mnt/", "/run/media/"];

/** A drive's file system: a stick with two is two of these. */
export type Drive = {
  /** The object it is on the bus. */
  id: string;
  /** What it is taken out by, if it can be. */
  hardware: string | undefined;
  /** Whether it needs its password before it can be mounted. */
  locked: boolean;
  name: string;
  /** The folder it is at, once mounted. */
  path: string | undefined;
};

export type Drives = {
  /** Makes everything on `drive`'s hardware safe to unplug. */
  eject: (drive: Drive) => Promise<void>;
  /** Mounts `drive`, and gives the folder it is at. */
  mount: (drive: Drive) => Promise<string>;
  /**
   * Unlocks `drive`, mounts what is in it, and gives the folder it is at.
   * Rejects with a `WrongPasswordError` when `password` doesn't open it.
   */
  unlock: (drive: Drive, password: string) => Promise<string>;
  /** Hears the drives now and after each change, until stopped. */
  watch: (onDrives: (drives: readonly Drive[]) => void) => () => void;
};

export const systemDrives = (dbus: Pick<Dbus, "call" | "match">): Drives => {
  const read = async () => objectsOf(await dbus.call(MANAGED));
  const mount = async (id: string) => {
    const reply = await dbus.call(asking(id, FILESYSTEM, "Mount"));
    try {
      return pathReply.parse(answered(reply).body)[0];
    } catch (error) {
      // Something else, such as another file manager, was faster.
      const path = isMounted(error)
        ? (await read())[id]?.[FILESYSTEM]?.MountPoints[0]
        : undefined;
      if (path === undefined) {
        throw error;
      } else {
        return path;
      }
    }
  };
  return {
    eject: async ({ hardware, name }) => {
      if (hardware === undefined) {
        throw new Error(`${name} can't be taken out`);
      } else {
        const objects = await read();
        for (const { id, path } of drivesIn(objects)) {
          if (path !== undefined && plainOf(objects, id)?.Drive === hardware) {
            answered(await dbus.call(asking(id, FILESYSTEM, "Unmount")));
          }
        }
        for (const [id, held] of Object.entries(objects)) {
          if (
            held[BLOCK]?.Drive === hardware &&
            held[ENCRYPTED] !== undefined &&
            !isLocked(objects, id)
          ) {
            answered(await dbus.call(asking(id, ENCRYPTED, "Lock")));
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
    mount: ({ id }) => mount(id),
    unlock: async ({ id }, password) => {
      const reply = await dbus.call({
        ...asking(id, ENCRYPTED, "Unlock"),
        body: [password, {}],
        signature: "sa{sv}",
      });
      return mount(pathReply.parse(unlocked(reply).body)[0]);
    },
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

/** The password doesn't open the drive. */
export class WrongPasswordError extends Error {}

/** What a call to unlock answered. */
const unlocked = <T extends NonNullable<unknown>>(
  reply: Result<T, SystemError>,
): T => {
  try {
    return answered(reply);
  } catch (error) {
    // UDisks names no error for a wrong password.
    throw error instanceof CallError &&
      error.message.startsWith(`${SERVICE}.Error.Failed: Error unlocking`)
      ? new WrongPasswordError(error.message, { cause: error })
      : error;
  }
};

/** Whether `error` says that no UDisks runs here. */
const isMissing = (error: unknown): boolean =>
  error instanceof CallError &&
  error.refused.kind === SystemErrorKind.Dbus &&
  error.message.startsWith("org.freedesktop.DBus.Error.ServiceUnknown");

/** Whether `error` says that the drive is mounted already. */
const isMounted = (error: unknown): boolean =>
  error instanceof CallError &&
  error.message.startsWith(`${SERVICE}.Error.AlreadyMounted`);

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

/** A reply of one path: a folder, or an object on the bus. */
const pathReply = z.tuple([z.string()]);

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
        CryptoBackingDevice: variant(z.string()),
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
    [ENCRYPTED]: z.object({}).optional(),
    [FILESYSTEM]: z
      .object({ MountPoints: variant(z.array(pathSchema)) })
      .optional(),
  }),
);

type Objects = z.output<typeof objectsSchema>;

const objectsOf = (
  reply: Result<{ body: readonly unknown[] }, SystemError>,
): Objects => z.tuple([objectsSchema]).parse(answered(reply).body)[0];

/**
 * The block at `id`, or for what an unlocked one holds, the locked one it came
 * from: UDisks ties only that one to its hardware, and knows if it's the
 * system's.
 */
const plainOf = (objects: Objects, id: string) => {
  const block = objects[id]?.[BLOCK];
  return block === undefined
    ? undefined
    : (objects[block.CryptoBackingDevice]?.[BLOCK] ?? block);
};

/** Whether the encrypted block at `id` is still to be unlocked. */
const isLocked = (objects: Objects, id: string): boolean =>
  !Object.values(objects).some(
    (held) => held[BLOCK]?.CryptoBackingDevice === id,
  );

/** The drives in `objects` the user would look for, by name. */
const drivesIn = (objects: Objects): readonly Drive[] =>
  Object.entries(objects)
    .flatMap(([id, held]) => {
      const { [BLOCK]: block, [FILESYSTEM]: filesystem } = held;
      const plain = plainOf(objects, id);
      const locked = held[ENCRYPTED] !== undefined && isLocked(objects, id);
      if (
        block === undefined ||
        plain === undefined ||
        (filesystem === undefined && !locked)
      ) {
        return [];
      } else {
        const path = filesystem?.MountPoints[0];
        const shown = plain.HintSystem
          ? BROWSED.some((folder) => path?.startsWith(folder) === true)
          : !plain.HintIgnore;
        const drive = objects[plain.Drive]?.[DRIVE];
        return shown
          ? [
              {
                hardware:
                  drive !== undefined &&
                  (drive.CanPowerOff || drive.Ejectable || drive.Removable)
                    ? plain.Drive
                    : undefined,
                id,
                locked,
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
