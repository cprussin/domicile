import { readdirSync, readFileSync, readlinkSync } from "node:fs";

import type { Descriptor, Interval, Reading } from "./power";
import { cpuTicks, drmClients, interval, summarize } from "./power";

/**
 * Captures each program's i915 render-engine busy time, processor-package
 * power and CPU on the running desktop, and prints the capture as JSON. Run
 * as root: only root reads RAPL's counters and other users' fdinfo. Starts
 * nothing and moves nothing; records executable paths, never titles or
 * command lines.
 */
const [label, secondsText = "30", everyText = "5"] = process.argv.slice(2);
if (label === undefined) {
  throw new Error(
    "usage: power-main.ts <label> [seconds] [interval seconds]",
  );
}
const seconds = Number(secondsText);
const every = Number(everyText);
if (!(seconds > 0 && every > 0)) {
  throw new Error(
    `seconds and interval seconds must be positive: ${secondsText}, ${everyText}`,
  );
}

const POWERCAP = "/sys/class/powercap";

const startedAt = new Date().toISOString();

/**
 * Whether `error` says a descriptor closed or a process exited between its
 * listing and its read. Such a file holds no DRM client to watch.
 */
const gone = (error: unknown): boolean =>
  error instanceof Error &&
  "code" in error &&
  (error.code === "ENOENT" || error.code === "ESRCH");

/** `read()`, or undefined when what it reads went away since it was listed. */
const unlessGone = <T>(read: () => T): T | undefined => {
  try {
    return read();
  } catch (error) {
    if (gone(error)) {
      return undefined;
    } else {
      throw error;
    }
  }
};

/**
 * Every open file of process `pid`, as its fdinfo reads, named by the
 * process's executable path. Not by `comm`: the engine's binary is `chrome`,
 * as a native Chrome's is.
 */
const descriptorsOf = (pid: string): Descriptor[] => {
  const program = unlessGone(() => readlinkSync(`/proc/${pid}/exe`));
  const fds = unlessGone(() => readdirSync(`/proc/${pid}/fdinfo`));
  if (program === undefined || fds === undefined) {
    return [];
  } else {
    return fds.flatMap((fd) => {
      const path = `/proc/${pid}/fdinfo/${fd}`;
      const fdinfo = unlessGone(() => readFileSync(path, "utf8"));
      return fdinfo === undefined ? [] : [{ fdinfo, path, program }];
    });
  }
};

/** A whole number a /sys file holds. */
const counter = (path: string): number => {
  const text = readFileSync(path, "utf8").trim();
  if (/^\d+$/u.test(text)) {
    return Number(text);
  } else {
    throw new Error(`${path} holds no count: ${text}`);
  }
};

// The i915 DRM clients open now. Each reading re-reads only theirs.
const watched = drmClients(
  readdirSync("/proc")
    .filter((entry) => /^\d+$/u.test(entry))
    .flatMap(descriptorsOf),
).filter(({ driver }) => driver === "i915");
if (!watched.some(({ engineNs }) => engineNs.render !== undefined)) {
  throw new Error("no i915 DRM client reports drm-engine-render");
}

// Each processor package's zone, `intel-rapl:<n>` named `package-<n>`: not
// its subzones (`intel-rapl:0:0`), the `intel-rapl-mmio` copy or `psys`.
const packages = readdirSync(POWERCAP)
  .filter((entry) => /^intel-rapl:\d+$/u.test(entry))
  .map((entry) => ({
    directory: `${POWERCAP}/${entry}`,
    maxEnergyUj: counter(`${POWERCAP}/${entry}/max_energy_range_uj`),
    name: readFileSync(`${POWERCAP}/${entry}/name`, "utf8").trim(),
  }))
  .filter(({ name }) => name.startsWith("package"));
if (packages.length === 0) {
  throw new Error(`no RAPL package zone under ${POWERCAP}`);
}

/** One reading. A watched descriptor that closed since discovery throws. */
const read = (): Reading => ({
  atMs: performance.now(),
  ...cpuTicks(readFileSync("/proc/stat", "utf8")),
  clients: drmClients(
    watched.map(({ path, program }) => ({
      fdinfo: readFileSync(path, "utf8"),
      path,
      program,
    })),
  ),
  zones: packages.map(({ directory, maxEnergyUj, name }) => ({
    energyUj: counter(`${directory}/energy_uj`),
    maxEnergyUj,
    name,
  })),
});

// The sampler's own CPU from here on: not the scan of every process above.
const cpuAtStart = process.cpuUsage();
// Each interval is timed by its readings, so a late wake-up skews nothing.
const first = read();
const intervals: Interval[] = [];
let previous = first;
while (previous.atMs - first.atMs < seconds * 1000) {
  await new Promise((resolve) => {
    setTimeout(resolve, every * 1000);
  });
  const current = read();
  intervals.push(interval(previous, current));
  previous = current;
}

const collector = process.cpuUsage(cpuAtStart);
// biome-ignore lint/suspicious/noConsole: the capture is the output
console.log(
  JSON.stringify(
    {
      collectorCpuMs: (collector.user + collector.system) / 1000,
      intervals,
      label,
      startedAt,
      summary: summarize(intervals),
    },
    null,
    2,
  ),
);
