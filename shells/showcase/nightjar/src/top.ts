// What the machine and the desk's windows use, read from Linux's `/proc`.

/** The numbers after a line's name. */
const numbersOf = (line: string): readonly number[] =>
  line.trim().split(/\s+/).slice(1).map(Number);

const lineOf = (text: string, name: string): readonly number[] =>
  numbersOf(
    text.split("\n").find((line) => line.trim().startsWith(name)) ?? "",
  );

const total = (numbers: readonly number[]): number =>
  numbers.reduce((sum, number) => sum + number, 0);

/** In percent, between two readings of `/proc/stat`. */
export const cpuUse = (before: string, after: string): number => {
  const [was, now] = [lineOf(before, "cpu "), lineOf(after, "cpu ")];
  const passed = total(now) - total(was);
  // The fourth is idle, and the fifth is waiting on a disk.
  const idle = total(now.slice(3, 5)) - total(was.slice(3, 5));
  return passed === 0 ? 0 : Math.round(100 * (1 - idle / passed));
};

/** In percent, from `/proc/meminfo`. */
export const memoryUse = (text: string): { memory: number; swap: number } => {
  const used = (all: string, free: string): number => {
    const [size = 0] = lineOf(text, all);
    const [left = 0] = lineOf(text, free);
    return size === 0 ? 0 : Math.round(100 * (1 - left / size));
  };
  return {
    memory: used("MemTotal:", "MemAvailable:"),
    swap: used("SwapTotal:", "SwapFree:"),
  };
};

/** In bytes a second, between two readings of `/proc/net/dev`. */
export const networkRate = (
  before: string,
  after: string,
  seconds: number,
): { down: number; up: number } => {
  const [was, now] = [bytesOf(before), bytesOf(after)];
  return {
    down: Math.max(0, (now.down - was.down) / seconds),
    up: Math.max(0, (now.up - was.up) / seconds),
  };
};

const bytesOf = (text: string): { down: number; up: number } => {
  const devices = text
    .split("\n")
    .slice(2)
    .filter((line) => line.includes(":") && !line.trim().startsWith("lo:"))
    // A long number can touch the colon.
    .map((line) => numbersOf(line.replace(":", ": ")));
  return {
    down: total(devices.map(([down = 0]) => down)),
    up: total(devices.map((numbers) => numbers[8] ?? 0)),
  };
};

/** Linux tells processes' time in hundredths, and memory in 4 KB pages. */
const TICKS = 100;
const PAGES_PER_MB = 256;

export type ProcessUse = { name: string; cpu: number; megabytes: number };

/** Between two readings of `/proc/<pid>/stat`. */
export const processUse = (
  before: string,
  after: string,
  seconds: number,
): ProcessUse => {
  const [was, now] = [statOf(before), statOf(after)];
  return {
    cpu: Math.round((1000 * (now.ticks - was.ticks)) / TICKS / seconds) / 10,
    megabytes: Math.round(now.pages / PAGES_PER_MB),
    name: now.name,
  };
};

const statOf = (text: string) => {
  // The name is in brackets, and can have any of its own.
  const [open, close] = [text.indexOf("("), text.lastIndexOf(")")];
  // From the third field on.
  const fields = text.slice(close + 2).split(" ");
  return {
    name: text.slice(open + 1, close),
    pages: Number(fields[21] ?? 0),
    ticks: Number(fields[11] ?? 0) + Number(fields[12] ?? 0),
  };
};

const UNITS = [
  { name: "d", seconds: 86_400 },
  { name: "h", seconds: 3600 },
  { name: "m", seconds: 60 },
];

/** From `/proc/uptime`. */
export const upFor = (text: string): string => {
  const seconds = Number.parseFloat(text);
  const parts = UNITS.map((unit, index) => {
    const larger = UNITS[index - 1]?.seconds ?? Number.POSITIVE_INFINITY;
    return {
      count: Math.floor((seconds % larger) / unit.seconds),
      name: unit.name,
    };
  });
  const first = parts.findIndex(({ count }) => count > 0);
  return first === -1
    ? "0m"
    : parts
        .slice(first, first + 2)
        .map(({ count, name }) => `${count}${name}`)
        .join(" ");
};
