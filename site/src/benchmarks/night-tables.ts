// Every measure of the benchmark night the benchmarks page shows, read from
// night-tables.json: the night's summary, one table per measure. Swap in a new
// night by replacing that file; the page reads only it.

import data from "./night-tables.json";

/** The desktops measured, Domicile first. */
export const DESKTOPS = [
  "domicile",
  "gnome",
  "hyprland",
  "plasma",
  "sway",
] as const;

export type Desktop = (typeof DESKTOPS)[number];

export const DESKTOP_NAMES: Record<Desktop, string> = {
  domicile: "Domicile",
  gnome: "GNOME",
  hyprland: "Hyprland",
  plasma: "Plasma",
  sway: "Sway",
};

/**
 * The workloads, from the least open to the most, so a table reads as apps
 * being opened one after another.
 */
export const WORKLOADS = [
  "rest",
  "web",
  "chat-and-web",
  "chat-web-and-editor",
] as const;

/**
 * How a desktop's cell compares with Domicile's: beyond chance and noise (≠),
 * within them (≈), or not compared (Domicile itself, or a table with no test).
 */
export type Mark = "≠" | "≈" | "";

/** One desktop on one workload, over the night's runs. */
export type Row = {
  desktop: Desktop;
  workload: string;
  median: number;
  min: number;
  max: number;
  unit: string;
  mark: Mark;
};

export type Table = { title: string; note: string; rows: readonly Row[] };

export type NightTables = {
  date: string;
  release: string;
  runs: number;
  boots: { passed: number; of: number };
  /** The commit and engine measured. */
  measured: string;
  /** Whether the night isn't cleared to publish yet. */
  preliminary: boolean;
  headline: string;
  highlights: readonly { value: string; text: string }[];
  notes: readonly string[];
  tables: readonly Table[];
};

const isDesktop = (name: unknown): name is Desktop =>
  (DESKTOPS as readonly unknown[]).includes(name);

const isMark = (mark: unknown): mark is Mark =>
  mark === "≠" || mark === "≈" || mark === "";

/** A row as the summary writes it: desktop, workload, median, min, max, unit, mark. */
export const rowOf = (row: readonly unknown[]): Row => {
  const [desktop, workload, median, min, max, unit, mark] = row;
  if (
    !isDesktop(desktop) ||
    typeof workload !== "string" ||
    typeof median !== "number" ||
    typeof min !== "number" ||
    typeof max !== "number" ||
    typeof unit !== "string" ||
    !isMark(mark)
  ) {
    throw new Error(`benchmarks: a row doesn't read: ${JSON.stringify(row)}`);
  } else {
    return { desktop, mark, max, median, min, unit, workload };
  }
};

export const NIGHT_TABLES: NightTables = {
  ...data,
  tables: data.tables.map(({ note, rows, t }) => ({
    note,
    rows: rows.map(rowOf),
    title: t,
  })),
};

/** `table`'s workloads in {@link WORKLOADS} order, then any others. */
export const workloadsOf = (table: Table): string[] => {
  const measured = new Set(table.rows.map(({ workload }) => workload));
  return [
    ...WORKLOADS.filter((workload) => measured.has(workload)),
    ...[...measured].filter(
      (workload) => !(WORKLOADS as readonly string[]).includes(workload),
    ),
  ];
};

/** The page's sections, each the tables whose titles start one of its ways. */
const GROUPS: readonly { id: string; title: string; starts: string[] }[] = [
  { id: "speed", starts: ["Browser:", "Editor:", "Slack:"], title: "Speed" },
  {
    id: "memory",
    starts: ["Memory", "Peak memory", "Session processes", "GPU memory"],
    title: "Memory",
  },
  {
    id: "cpu",
    starts: ["CPU", "Load average", "QEMU", "GPU busy"],
    title: "CPU and GPU",
  },
  {
    id: "input",
    starts: ["Animation", "Frame cadence", "Key press", "Key presses"],
    title: "Smoothness and input",
  },
  { id: "size", starts: ["Installed", "Network"], title: "Size and traffic" },
];

export type Group = { id: string; title: string; tables: readonly Table[] };

/** `tables` in the page's sections, each table once; the rest under More. */
export const groupsOf = (tables: readonly Table[]): Group[] => {
  const placed = new Set<Table>();
  const groups = GROUPS.map(({ id, starts, title }) => {
    const mine = tables.filter(
      (table) =>
        !placed.has(table) &&
        starts.some((start) => table.title.startsWith(start)),
    );
    for (const table of mine) {
      placed.add(table);
    }
    return { id, tables: mine, title };
  });
  const rest = tables.filter((table) => !placed.has(table));
  return [...groups, { id: "more", tables: rest, title: "More" }].filter(
    ({ tables: mine }) => mine.length > 0,
  );
};
