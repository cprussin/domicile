import type { Spread } from "./summary";
import { spread } from "./summary";

/** fdinfo's prefix for an engine's busy time, `drm-engine-<name>:\t<n> ns`. */
const ENGINE_PREFIX = "drm-engine-";

/**
 * One open file of a process: its fdinfo text, where it was read, and the
 * process's executable path.
 */
export type Descriptor = { fdinfo: string; path: string; program: string };

/** A DRM file, with the time each of its engines has run for it. */
type DrmClient = {
  driver: string;
  /** Nanoseconds each engine spent on this client since it opened, by name. */
  engineNs: Readonly<Record<string, number>>;
  /** `<drm-pdev>/<drm-client-id>`: one per DRM file. */
  id: string;
  path: string;
  /** Each program that holds it, joined by ` + `. */
  program: string;
};

/** A RAPL zone's energy counter, which wraps at `maxEnergyUj`. */
type EnergyZone = { energyUj: number; maxEnergyUj: number; name: string };

/** Ticks of every core together, from /proc/stat. */
type CpuTicks = { busyTicks: number; totalTicks: number };

/** One read of the watched DRM clients, the RAPL zones and /proc/stat. */
export type Reading = CpuTicks & {
  atMs: number;
  clients: readonly DrmClient[];
  zones: readonly EnergyZone[];
};

/** What the desktop spent between two readings. */
export type Interval = {
  /** Share of every core's time: 100 is all cores busy. */
  cpuPercent: number;
  /** Share of the interval the render engine ran each program's clients. */
  renderPercent: Readonly<Record<string, number>>;
  seconds: number;
  /** Processor-package power, every package summed. */
  watts: number;
};

/** The median and range of each measure across a capture's intervals. */
type Summary = {
  cpuPercent: Spread;
  renderPercent: Readonly<Record<string, Spread>>;
  watts: Spread;
};

/**
 * The DRM clients among `descriptors`, one per `drm-pdev` and
 * `drm-client-id`. Several descriptors, in one process or several, can hold
 * one DRM file: logind keeps the card it opens for a session. The client is
 * named for every program that holds it and read through the first
 * descriptor listed.
 */
export const drmClients = (
  descriptors: readonly Descriptor[],
): DrmClient[] => {
  const clients = descriptors.flatMap(({ fdinfo, path, program }) => {
    const fields = fdinfoFields(fdinfo);
    const driver = fields.get("drm-driver");
    const pdev = fields.get("drm-pdev");
    const clientId = fields.get("drm-client-id");
    if (driver === undefined || pdev === undefined || clientId === undefined) {
      return [];
    } else {
      return [
        {
          driver,
          engineNs: engineNs(fields),
          id: `${pdev}/${clientId}`,
          path,
          program,
        },
      ];
    }
  });
  return clients
    .filter(
      (client, index) =>
        clients.findIndex(({ id }) => id === client.id) === index,
    )
    .map((client) => ({ ...client, program: holders(clients, client.id) }));
};

/**
 * The ticks of every core from /proc/stat's first line, `cpu user nice system
 * idle iowait irq softirq steal guest guest_nice`. Guest time is already in
 * user and nice, so the total stops at steal.
 */
export const cpuTicks = (stat: string): CpuTicks => {
  const ticks = /^cpu +(\d+(?: +\d+){7,})/u
    .exec(stat)?.[1]
    ?.split(/ +/u)
    .map(Number);
  if (ticks === undefined) {
    throw new Error("/proc/stat starts with no `cpu` line of 8 counts");
  } else {
    const totalTicks = sum(ticks.slice(0, 8));
    // idle and iowait
    return { busyTicks: totalTicks - sum(ticks.slice(3, 5)), totalTicks };
  }
};

/**
 * What the desktop spent between two readings. `cpuPercent` is the share of
 * every core's time, where `summary.ts`'s counts cores busy.
 */
export const interval = (before: Reading, after: Reading): Interval => {
  const seconds = (after.atMs - before.atMs) / 1000;
  return {
    cpuPercent: round(
      (100 * (after.busyTicks - before.busyTicks)) /
        (after.totalTicks - before.totalTicks),
      2,
    ),
    renderPercent: renderPercent(before.clients, after.clients, seconds),
    seconds: round(seconds, 3),
    watts: round(
      sum(before.zones.map((zone) => energyUj(zone, after.zones))) /
        1e6 /
        seconds,
      3,
    ),
  };
};

/**
 * The median and range of each measure across `intervals`, and of each
 * program's render share over the intervals that name it.
 */
export const summarize = (intervals: readonly Interval[]): Summary => ({
  cpuPercent: spread(intervals.map(({ cpuPercent }) => cpuPercent)),
  renderPercent: spreadsByKey(
    intervals.map(({ renderPercent }) => renderPercent),
  ),
  watts: spread(intervals.map(({ watts }) => watts)),
});

/** A fan or temperature input of a hwmon chip, and the key it is recorded by. */
export type HwmonInput = {
  /** The input's file in the chip's directory, such as `fan1_input`. */
  file: string;
  /** `<chip name> <label>`, such as `thinkpad fan1` or `coretemp Package id 0`. */
  key: string;
  kind: "fan" | "temp";
};

/** Each fan's speed and each temperature at one moment, by input key. */
export type Sensors = {
  fansRpm: Readonly<Record<string, number>>;
  temperaturesC: Readonly<Record<string, number>>;
};

/** A power supply's state, from its `/sys/class/power_supply/<name>` files. */
type PowerSupply = {
  /** A battery's charge, `capacity`. */
  capacityPercent?: number;
  name: string;
  /** A mains adapter's `online`: whether it is plugged in. */
  online?: boolean;
  /** A battery's `status`, such as `Discharging`. */
  status?: string;
  /** `type`, such as `Battery` or `Mains`. */
  type: string;
};

/**
 * The fan and temperature inputs among `files`, the names in one hwmon
 * chip's directory. `chip` is the chip's `name`, and `labels` the text of each
 * input's `<stem>_label` file by stem (`temp1`). An input with no label file
 * is keyed by its stem.
 */
export const hwmonInputs = (
  chip: string,
  files: readonly string[],
  labels: Readonly<Record<string, string>>,
): HwmonInput[] =>
  files
    .toSorted()
    .flatMap((file) => {
      const match = /^((fan|temp)\d+)_input$/u.exec(file);
      const stem = match?.[1];
      const kind = match?.[2];
      return stem === undefined || (kind !== "fan" && kind !== "temp")
        ? []
        : [{ file, key: `${chip} ${labels[stem] ?? stem}`, kind }];
    });

/**
 * Each input's value from its file's text: a fan's in RPM, a temperature's
 * from the kernel's millidegrees to degrees Celsius. An input whose text is
 * no number, as a sensor that cannot be read writes, is left out.
 */
export const sensors = (
  inputs: readonly { input: HwmonInput; text: string }[],
): Sensors => {
  const values = inputs.flatMap(({ input, text }) => {
    const trimmed = text.trim();
    return /^-?\d+$/u.test(trimmed)
      ? [{ ...input, value: Number(trimmed) }]
      : [];
  });
  return {
    fansRpm: Object.fromEntries(
      values
        .filter(({ kind }) => kind === "fan")
        .map(({ key, value }) => [key, value] as const),
    ),
    temperaturesC: Object.fromEntries(
      values
        .filter(({ kind }) => kind === "temp")
        .map(({ key, value }) => [key, value / 1000] as const),
    ),
  };
};

/** The median and range of each fan and temperature across `readings`. */
export const summarizeSensors = (
  readings: readonly Sensors[],
): {
  fansRpm: Readonly<Record<string, Spread>>;
  temperaturesC: Readonly<Record<string, Spread>>;
} => ({
  fansRpm: spreadsByKey(readings.map(({ fansRpm }) => fansRpm)),
  temperaturesC: spreadsByKey(
    readings.map(({ temperaturesC }) => temperaturesC),
  ),
});

/**
 * Each power supply's state from its directory's files, by file name. A
 * battery reports `status` and `capacity`; a mains adapter `online`.
 */
export const powerSupply = (
  name: string,
  files: Readonly<Record<string, string | undefined>>,
): PowerSupply => {
  const capacity = files.capacity?.trim();
  const online = files.online?.trim();
  const status = files.status?.trim();
  return {
    name,
    type: files.type?.trim() ?? "Unknown",
    ...(capacity !== undefined && /^\d+$/u.test(capacity)
      ? { capacityPercent: Number(capacity) }
      : {}),
    ...(online === undefined ? {} : { online: online === "1" }),
    ...(status === undefined ? {} : { status }),
  };
};

/** The median and range of each key's values over the records that name it. */
const spreadsByKey = (
  records: readonly Readonly<Record<string, number>>[],
): Record<string, Spread> =>
  Object.fromEntries(
    [...new Set(records.flatMap((record) => Object.keys(record)))]
      .toSorted()
      .map(
        (key) =>
          [
            key,
            spread(
              records.flatMap((record) => {
                const value = record[key];
                return value === undefined ? [] : [value];
              }),
            ),
          ] as const,
      ),
  );

/** The programs among `clients` that hold DRM file `id`, each once. */
const holders = (clients: readonly DrmClient[], id: string): string =>
  [
    ...new Set(
      clients
        .filter((client) => client.id === id)
        .map(({ program }) => program),
    ),
  ].join(" + ");

/** An fdinfo's `key:\tvalue` lines, by key. */
const fdinfoFields = (fdinfo: string): ReadonlyMap<string, string> =>
  new Map(
    fdinfo.split("\n").flatMap((line) => {
      const colon = line.indexOf(":");
      return colon === -1
        ? []
        : [[line.slice(0, colon), line.slice(colon + 1).trim()] as const];
    }),
  );

/** Each engine's busy time; `drm-engine-capacity-*` counts engines. */
const engineNs = (
  fields: ReadonlyMap<string, string>,
): Record<string, number> =>
  Object.fromEntries(
    [...fields].flatMap(([key, value]) =>
      key.startsWith(ENGINE_PREFIX) && value.endsWith(" ns")
        ? [[key.slice(ENGINE_PREFIX.length), nanoseconds(value)] as const]
        : [],
    ),
  );

/** `<n> ns` as a number. */
const nanoseconds = (value: string): number => {
  const digits = value.slice(0, -" ns".length);
  if (/^\d+$/u.test(digits)) {
    return Number(digits);
  } else {
    throw new Error(`not a count of nanoseconds: ${value}`);
  }
};

/** Each program's render-engine time as a percentage of `seconds`. */
const renderPercent = (
  before: readonly DrmClient[],
  after: readonly DrmClient[],
  seconds: number,
): Record<string, number> => {
  const busy = before.flatMap((client) => {
    const start = client.engineNs.render;
    return start === undefined
      ? []
      : [{ ns: renderNsAfter(client, after) - start, program: client.program }];
  });
  return Object.fromEntries(
    [...new Set(busy.map(({ program }) => program))].map(
      (program) =>
        [
          program,
          round(
            (100 *
              sum(
                busy
                  .filter((entry) => entry.program === program)
                  .map(({ ns }) => ns),
              )) /
              (seconds * 1e9),
            2,
          ),
        ] as const,
    ),
  );
};

/**
 * `client`'s render-engine time in `after`. A client that closed means the
 * workload changed during the capture, so it fails rather than skews it.
 */
const renderNsAfter = (
  client: DrmClient,
  after: readonly DrmClient[],
): number => {
  const ns = after.find(({ id }) => id === client.id)?.engineNs.render;
  if (ns === undefined) {
    throw new Error(`DRM client ${client.id} of ${client.program} went away`);
  } else {
    return ns;
  }
};

/** Microjoules `before`'s zone counted up to `after`, across one wrap. */
const energyUj = (before: EnergyZone, after: readonly EnergyZone[]): number => {
  const end = after.find(({ name }) => name === before.name);
  if (end === undefined) {
    throw new Error(`RAPL zone ${before.name} went away`);
  } else {
    return end.energyUj >= before.energyUj
      ? end.energyUj - before.energyUj
      : end.energyUj + before.maxEnergyUj - before.energyUj;
  }
};

const sum = (values: readonly number[]): number =>
  values.reduce((total, value) => total + value, 0);

/** `value` to `places` decimals. */
const round = (value: number, places: number): number =>
  Math.round(value * 10 ** places) / 10 ** places;
