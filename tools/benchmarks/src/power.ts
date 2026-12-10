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
export const summarize = (intervals: readonly Interval[]): Summary => {
  const programs = [
    ...new Set(
      intervals.flatMap(({ renderPercent }) => Object.keys(renderPercent)),
    ),
  ].toSorted();
  return {
    cpuPercent: spread(intervals.map(({ cpuPercent }) => cpuPercent)),
    renderPercent: Object.fromEntries(
      programs.map(
        (program) =>
          [
            program,
            spread(
              intervals.flatMap(({ renderPercent }) => {
                const percent = renderPercent[program];
                return percent === undefined ? [] : [percent];
              }),
            ),
          ] as const,
      ),
    ),
    watts: spread(intervals.map(({ watts }) => watts)),
  };
};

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
