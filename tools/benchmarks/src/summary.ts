import { z } from "zod";

/**
 * What the host reads beside each sample when the VM draws on its GPU:
 * QEMU's CPU ticks and its share of the card.
 */
const hostSampleSchema = z.object({
  gpuMib: z.number(),
  gpuPercent: z.number(),
  qemuTicks: z.number(),
  seconds: z.number(),
});

/** One reading the VM takes every few seconds of the measured window. */
const sampleSchema = z.object({
  busyTicks: z.number(),
  host: hostSampleSchema.optional(),
  load1: z.number(),
  // Every process's memory: never none.
  pssKib: z.number().positive(),
  sessionPssKib: z.number(),
  /** Time the host gave its other work; not in `busyTicks`. */
  stealTicks: z.number().optional(),
  totalTicks: z.number(),
  usedKib: z.number(),
});

/** What one boot of one desktop under one workload measured. */
const runSchema = z.object({
  cores: z.number().int().positive(),
  /** The CPU the VM saw, and when the run ended. */
  cpu: z.string().optional(),
  desktop: z.string(),
  finishedAt: z.string().optional(),
  hostTicksPerSecond: z.number().positive().optional(),
  /** Measures taken once per run, by name: see `MEASURES`. */
  measures: z.record(z.string(), z.number()),
  /** Each output's mode and refresh rate, as `wayland-info` lists it. */
  outputs: z.array(z.string()).optional(),
  /** What the run had to try twice, such as Slack's sign-in link. */
  retried: z.array(z.string()).optional(),
  run: z.number().int(),
  samples: z.array(sampleSchema).min(2),
  /** The busiest threads over the window, as % of one core. */
  threads: z
    .array(z.object({ cpuPercent: z.number(), name: z.string() }))
    .optional(),
  top: z.array(z.object({ name: z.string(), pssKib: z.number() })),
  /** Each app's page size, width then height, in CSS pixels. */
  viewports: z.record(z.string(), z.tuple([z.number(), z.number()])).optional(),
  workload: z.string(),
});

export type Run = z.infer<typeof runSchema>;

/** Said under every launch table: the two sides start from different places. */
const WARM_ENGINE =
  "Domicile's engine is already running when an app starts, so it opens a window in it; on the other desktops each app starts its own Chromium or Electron.";

/** Said under the key lag tables. */
const KEY_LAG =
  "From the kernel's stamp on the key press to the page's next frame callback: compositing and scanout after it aren't included. GNOME: – because QEMU's keys never reach the page there.";

/**
 * Each once-per-run measure's table title, unit and a note under it, in
 * table order.
 */
const MEASURES: Readonly<
  Record<string, { note?: string; title: string; unit: string }>
> = {
  browserFirstPaintSeconds: {
    note: `${WARM_ENGINE} Domicile opens the page last, after the other two and the split beside Slack.`,
    title: "Browser: start to Hacker News first drawn",
    unit: " s",
  },
  browserLaunchSeconds: {
    note: `${WARM_ENGINE} Domicile opens each page with its own \`domicile open\`, and splits the first beside Slack before opening the rest; Chromium is given all three at once. Real sites, so the network counts.`,
    title: "Browser: start to every page loaded",
    unit: " s",
  },
  editorLaunchSeconds: {
    note: WARM_ENGINE,
    title: "Editor: start to workbench ready",
    unit: " s",
  },
  frameRate: {
    note: "A page animating every frame. Read it against each desktop's refresh rate, in the run's `outputs`.",
    title: "Frame rate of an animated page",
    unit: " fps",
  },
  gpuBusyPercent: {
    title: "GPU busy, averaged over the window (read on the host)",
    unit: "%",
  },
  inputLagMs: {
    note: KEY_LAG,
    title: "Key press to the page's next frame (median)",
    unit: " ms",
  },
  inputLagP95Ms: {
    note: KEY_LAG,
    title: "Key press to the page's next frame (95th percentile)",
    unit: " ms",
  },
  keysAnswered: { title: "Key presses the page saw, of 20", unit: "" },
  longFrames: {
    title: "Long frames of an animated page (over 25 ms, per 10 s)",
    unit: "",
  },
  slackLaunchSeconds: {
    note: WARM_ENGINE,
    title: "Slack: start to signed in",
    unit: " s",
  },
  storeMib: {
    note: "Every store also holds the benchmark's own tools. Domicile's holds Slack and VSCodium without the Electron they bundle (`lib.withoutElectron`), and no Chromium: its engine is the browser and runs both apps. The others hold stock Chromium, Slack and VSCodium.",
    title: "Installed size (the VM's whole Nix store)",
    unit: " MiB",
  },
};

/**
 * The median of a measure across runs, its lowest and highest run, and how
 * many runs took it.
 */
type Spread = { max: number; median: number; min: number; runs: number };

/** A desktop under a workload, across its runs. */
export type Row = {
  cpuPercent: Spread;
  desktop: string;
  /** Memory in use at the window's end less at its start. */
  driftMib: Spread;
  /** Read on the host, for runs on its GPU. */
  host?: { gpuMib: Spread; qemuCpuPercent: Spread };
  load1: Spread;
  /** Once-per-run measures, by name. */
  measures: Record<string, Spread>;
  /** The most memory in use at any sample. */
  peakMib: Spread;
  /** What any run had to try twice, by run. */
  retried: string[];
  runs: number;
  sessionPssMib: Spread;
  /** The CPU models its runs ran on. */
  cpus: string[];
  /** The outputs' modes and each app's page size, in its first run. */
  outputs: string[];
  viewports: Record<string, [number, number]>;
  /** CPU the host took for its other work, for runs that read it. */
  stealPercent?: Spread;
  /** The programs holding the most memory, by their median run. */
  programs: { mib: number; name: string }[];
  /** The busiest threads by their median run, for groups that read them. */
  threads?: { cpuPercent: number; name: string }[];
  usedMib: Spread;
  workload: string;
};

/** Parses a run's JSON as the VM wrote it. */
export const parseRun = (json: string): Run =>
  runSchema.parse(JSON.parse(json));

/** The value at `index`, which the caller knows is in range. */
const at = (values: readonly number[], index: number): number => {
  const value = values[index];
  if (value === undefined) {
    throw new Error(`no value at ${String(index)} of ${String(values.length)}`);
  }
  return value;
};

/** The middle value, or the mean of the middle two. */
const median = (values: readonly number[]): number => {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (at(sorted, middle - 1) + at(sorted, middle)) / 2
    : at(sorted, middle);
};

/** The median and range of a measure across runs. */
const spread = (values: readonly number[]): Spread => ({
  max: Math.max(...values),
  median: median(values),
  min: Math.min(...values),
  runs: values.length,
});

/** KiB as whole MiB. */
const mib = (kib: number): number => Math.round(kib / 1024);

/** Cores kept busy over the window, as a percentage of one core. */
const cpuPercent = (run: Run): number => {
  const first = run.samples[0];
  const last = run.samples.at(-1);
  if (first === undefined || last === undefined) {
    throw new Error(`${run.desktop}/${run.workload} has no samples`);
  }
  const busy =
    (last.busyTicks - first.busyTicks) / (last.totalTicks - first.totalTicks);
  return Math.round(busy * run.cores * 100);
};

/** CPU the host took for its other work, as a percentage of one core. */
const stealPercent = (run: Run): number | undefined => {
  const first = run.samples[0];
  const last = run.samples.at(-1);
  if (first?.stealTicks === undefined || last?.stealTicks === undefined) {
    return undefined;
  }
  const stolen =
    (last.stealTicks - first.stealTicks) / (last.totalTicks - first.totalTicks);
  return Math.round(stolen * run.cores * 100);
};

/** The host's readings, which a run has on every sample or on none. */
const hostSamples = (run: Run) => {
  const host = run.samples.flatMap((sample) =>
    sample.host === undefined ? [] : [sample.host],
  );
  if (host.length === 0) {
    return undefined;
  }
  if (host.length !== run.samples.length) {
    throw new Error(
      `${run.desktop}/${run.workload} has host readings on some samples only`,
    );
  }
  return host;
};

/** QEMU's CPU, its GPU share and its GPU memory over the window. */
const hostMeasures = (run: Run) => {
  const host = hostSamples(run);
  if (host === undefined) {
    return undefined;
  }
  if (run.hostTicksPerSecond === undefined) {
    throw new Error(
      `${run.desktop}/${run.workload} has host readings but no tick rate`,
    );
  }
  const first = at(
    host.map((h) => h.qemuTicks),
    0,
  );
  const last = at(
    host.map((h) => h.qemuTicks),
    host.length - 1,
  );
  const seconds =
    at(
      host.map((h) => h.seconds),
      host.length - 1,
    ) -
    at(
      host.map((h) => h.seconds),
      0,
    );
  return {
    gpuMib: median(host.map((h) => h.gpuMib)),
    qemuCpuPercent: Math.round(
      ((last - first) / run.hostTicksPerSecond / seconds) * 100,
    ),
  };
};

/** The host's measures across a group's runs: on every run, or on none. */
const hostSpread = (
  measured: readonly ReturnType<typeof hostMeasures>[],
  name: string,
): Row["host"] => {
  const present = measured.flatMap((m) => (m === undefined ? [] : [m]));
  if (present.length === 0) {
    return undefined;
  }
  if (present.length !== measured.length) {
    throw new Error(`${name} mixes runs with and without host readings`);
  }
  return {
    gpuMib: spread(present.map((m) => m.gpuMib)),
    qemuCpuPercent: spread(present.map((m) => m.qemuCpuPercent)),
  };
};

/** Memory in use at the last sample less at the first. */
const driftMib = (run: Run): number => {
  const first = run.samples[0];
  const last = run.samples.at(-1);
  if (first === undefined || last === undefined) {
    throw new Error(`${run.desktop}/${run.workload} has no samples`);
  }
  return mib(last.usedKib - first.usedKib);
};

/** One run's measures: medians over its window, and its CPU. */
const perRun = (run: Run) => ({
  cpuPercent: cpuPercent(run),
  driftMib: driftMib(run),
  host: hostMeasures(run),
  load1: median(run.samples.map((sample) => sample.load1)),
  measures: run.measures,
  peakMib: mib(Math.max(...run.samples.map((sample) => sample.usedKib))),
  sessionPssMib: mib(median(run.samples.map((s) => s.sessionPssKib))),
  stealPercent: stealPercent(run),
  usedMib: mib(median(run.samples.map((sample) => sample.usedKib))),
});

/** Steal across a group's runs, when every run read it. */
const stealSpread = (
  stolen: readonly (number | undefined)[],
): Pick<Row, "stealPercent"> => {
  const read = stolen.flatMap((s) => (s === undefined ? [] : [s]));
  return read.length === stolen.length && read.length > 0
    ? { stealPercent: spread(read) }
    : {};
};

/** How many of a group's busiest threads its summary names. */
const BUSIEST = 15;

/**
 * Each thread's median across the runs, a run it spent nothing in counting as
 * nothing, busiest first; when every run read its threads.
 */
const threadMedians = (group: readonly Run[]): Pick<Row, "threads"> => {
  const read = group.flatMap((run) =>
    run.threads === undefined ? [] : [run.threads],
  );
  if (read.length === 0 || read.length !== group.length) {
    return {};
  }
  const names = new Set(read.flatMap((threads) => threads.map((t) => t.name)));
  const threads = [...names]
    .map((name) => ({
      cpuPercent: median(
        read.map(
          (threads) => threads.find((t) => t.name === name)?.cpuPercent ?? 0,
        ),
      ),
      name,
    }))
    .toSorted((a, b) => b.cpuPercent - a.cpuPercent)
    .slice(0, BUSIEST);
  return { threads };
};

/** How many of a group's biggest programs its summary names. */
const BIGGEST = 12;

/**
 * Each program's median memory across the runs, a run it held nothing in
 * counting as nothing, biggest first.
 */
const programMedians = (group: readonly Run[]): Row["programs"] =>
  [...new Set(group.flatMap((run) => run.top.map((program) => program.name)))]
    .map((name) => ({
      mib: mib(
        median(
          group.map((run) => run.top.find((p) => p.name === name)?.pssKib ?? 0),
        ),
      ),
      name,
    }))
    .toSorted((a, b) => b.mib - a.mib)
    .slice(0, BIGGEST);

/**
 * Each once-per-run measure across a group's runs, which all took it but a
 * run that retried what it times (`slack` for `slackLaunchSeconds`): a
 * retried launch isn't a launch, so it isn't timed.
 */
const measureSpreads = (
  group: readonly Run[],
  name: string,
): Record<string, Spread> => {
  const names = [...new Set(group.flatMap((run) => Object.keys(run.measures)))];
  return Object.fromEntries(
    names.map((measure) => {
      const values = group.flatMap((run) => {
        const value = run.measures[measure];
        if (value !== undefined) {
          return [value];
        }
        if ((run.retried ?? []).some((what) => measure.startsWith(what))) {
          return [];
        }
        throw new Error(`${name} took ${measure} on some runs only`);
      });
      if (values.length === 0) {
        throw new Error(`${name} retried ${measure} on every run`);
      }
      return [measure, spread(values)];
    }),
  );
};

/** Groups runs by desktop and workload, in the order each first appears. */
export const summarize = (runs: readonly Run[]): Row[] =>
  Map.groupBy(runs, (run) => `${run.desktop}\0${run.workload}`)
    .values()
    .map((group) => {
      const measured = group.map(perRun);
      const [first] = group;
      if (first === undefined) {
        throw new Error("a group with no runs");
      }
      const host = hostSpread(
        measured.map((m) => m.host),
        `${first.desktop}/${first.workload}`,
      );
      return {
        cpuPercent: spread(measured.map((m) => m.cpuPercent)),
        cpus: [
          ...new Set(
            group.flatMap((run) => (run.cpu === undefined ? [] : [run.cpu])),
          ),
        ],
        desktop: first.desktop,
        driftMib: spread(measured.map((m) => m.driftMib)),
        ...(host === undefined ? {} : { host }),
        load1: spread(measured.map((m) => m.load1)),
        measures: measureSpreads(group, `${first.desktop}/${first.workload}`),
        outputs: first.outputs ?? [],
        peakMib: spread(measured.map((m) => m.peakMib)),
        programs: programMedians(group),
        retried: group.flatMap((run) =>
          (run.retried ?? []).map((what) => `run ${String(run.run)}: ${what}`),
        ),
        runs: measured.length,
        sessionPssMib: spread(measured.map((m) => m.sessionPssMib)),
        viewports: first.viewports ?? {},
        ...stealSpread(measured.map((m) => m.stealPercent)),
        ...threadMedians(group),
        usedMib: spread(measured.map((m) => m.usedMib)),
        workload: first.workload,
      };
    })
    .toArray();

/** One measure as a table: a row per desktop, a column per workload. */
const table = (
  rows: readonly Row[],
  title: string,
  cell: (row: Row) => string,
  note?: string,
  expected?: number,
): string => {
  const desktops = [...new Set(rows.map((row) => row.desktop))];
  const workloads = [...new Set(rows.map((row) => row.workload))];
  // A group with fewer runs than the most any group has says how many it
  // has: its median stands on less.
  const most = expected ?? Math.max(...rows.map((row) => row.runs));
  const line = (cells: readonly string[]) => `| ${cells.join(" | ")} |`;
  return [
    `### ${title}`,
    "",
    line(["Desktop", ...workloads]),
    line(["---", ...workloads.map(() => "---")]),
    ...desktops.map((desktop) =>
      line([
        desktop,
        ...workloads.map((workload) => {
          const row = rows.find(
            (r) => r.desktop === desktop && r.workload === workload,
          );
          if (row === undefined) {
            return "–";
          }
          const value = cell(row);
          return row.runs < most && value !== "–"
            ? `${value} [${String(row.runs)} of ${String(most)} runs]`
            : value;
        }),
      ]),
    ),
    ...(note === undefined ? [] : ["", note]),
  ].join("\n");
};

/** The median run, then its range. */
const ranged = (value: Spread, unit: string): string =>
  `${String(value.median)}${unit} (${String(value.min)}–${String(value.max)})`;

/** A row's host measure, for a table of them. */
const hostCell =
  (measure: keyof NonNullable<Row["host"]>, unit: string) =>
  (row: Row): string =>
    row.host === undefined ? "–" : ranged(row.host[measure], unit);

/** Each group's biggest programs, a table per desktop and workload. */
const programTables = (rows: readonly Row[]): string =>
  [
    "### Biggest programs (PSS, median run)",
    ...rows.map((row) =>
      [
        "",
        `#### ${row.desktop}, ${row.workload}`,
        "",
        "| Program | Memory |",
        "| --- | --- |",
        ...row.programs.map((p) => `| ${p.name} | ${String(p.mib)} MiB |`),
      ].join("\n"),
    ),
  ].join("\n");

/** Each group's busiest threads, a table per desktop and workload. */
const threadTables = (rows: readonly Row[]): string[] => {
  const read = rows.flatMap((row) =>
    row.threads === undefined ? [] : [{ ...row, threads: row.threads }],
  );
  return read.length === 0
    ? []
    : [
        [
          "### Busiest threads (% of one core, median run)",
          ...read.map((row) =>
            [
              "",
              `#### ${row.desktop}, ${row.workload}`,
              "",
              "| Thread | CPU |",
              "| --- | --- |",
              ...row.threads.map(
                (t) => `| ${t.name} | ${String(t.cpuPercent)}% |`,
              ),
            ].join("\n"),
          ),
        ].join("\n"),
      ];
};

/** A table per once-per-run measure any row took, in `MEASURES` order. */
const measureTables = (rows: readonly Row[], expected?: number): string[] => {
  const taken = new Set(rows.flatMap((row) => Object.keys(row.measures)));
  const unknown = [...taken].filter((name) => MEASURES[name] === undefined);
  if (unknown.length > 0) {
    throw new Error(`no title for measures ${unknown.join(", ")}`);
  }
  return Object.entries(MEASURES)
    .filter(([name]) => taken.has(name))
    .map(([name, { note, title, unit }]) =>
      table(
        rows,
        title,
        (row) => {
          const value = row.measures[name];
          if (value === undefined) {
            return "–";
          }
          return value.runs < row.runs
            ? `${ranged(value, unit)} [${String(value.runs)} of ${String(row.runs)} runs]`
            : ranged(value, unit);
        },
        note,
        expected,
      ),
    );
};

/**
 * What each group ran on and how it was laid out: the CPU, the outputs'
 * modes and each app's page size. Runs on different CPUs are flagged: CPU,
 * launch and frame times compare only on the same CPU.
 */
const hardware = (rows: readonly Row[]): string => {
  const cpus = new Set(rows.flatMap((row) => row.cpus));
  return [
    "### What each ran on",
    ...(cpus.size > 1
      ? [
          "",
          `**The runs ran on ${String(cpus.size)} different CPUs.** Compare CPU, launch and frame times only between desktops on the same CPU.`,
        ]
      : []),
    "",
    "| Desktop | Workload | CPU | Outputs | Page sizes |",
    "| --- | --- | --- | --- | --- |",
    ...rows.map(
      (row) =>
        `| ${row.desktop} | ${row.workload} | ${row.cpus.join("; ") || "–"} | ${row.outputs.join("; ") || "–"} | ${
          Object.entries(row.viewports)
            .map(
              ([app, [width, height]]) =>
                `${app} ${String(width)}x${String(height)}`,
            )
            .join(", ") || "–"
        } |`,
    ),
  ].join("\n");
};

/** Every retry any run made, so none is hidden in a median. */
const retries = (rows: readonly Row[]): string[] => {
  const made = rows.flatMap((row) =>
    row.retried.map((what) => `- ${row.desktop}, ${row.workload}, ${what}`),
  );
  return made.length === 0
    ? []
    : [
        [
          "### Retried",
          "",
          "Slack's sign-in link, lost to its first-run screen, was given again to the running app, and its launch timed from then.",
          "",
          ...made,
        ].join("\n"),
      ];
};

/** The summary as markdown tables: the median run, then its range. */
export const markdown = (rows: readonly Row[], expected?: number): string => {
  // Every table, each saying how many runs a short group stands on.
  const tabled = (title: string, cell: (row: Row) => string, note?: string) =>
    table(rows, title, cell, note, expected);
  return [
    "Each cell is the median run, then the lowest and highest run.",
    ...retries(rows),
    tabled("Memory in use (whole VM)", (row) => ranged(row.usedMib, " MiB")),
    tabled("Peak memory in use (whole VM)", (row) =>
      ranged(row.peakMib, " MiB"),
    ),
    tabled("Memory growth over the window", (row) =>
      ranged(row.driftMib, " MiB"),
    ),
    tabled("Session processes (PSS)", (row) =>
      ranged(row.sessionPssMib, " MiB"),
    ),
    tabled("CPU (% of one core)", (row) => ranged(row.cpuPercent, "%")),
    tabled("Load average (1 min)", (row) => ranged(row.load1, "")),
    ...(rows.some((row) => row.stealPercent !== undefined)
      ? [
          tabled(
            "CPU the host took for its other work (steal, % of one core)",
            (row) =>
              row.stealPercent === undefined
                ? "–"
                : ranged(row.stealPercent, "%"),
          ),
        ]
      : []),
    ...(rows.some((row) => row.host !== undefined)
      ? [
          tabled("GPU memory (read on the host)", hostCell("gpuMib", " MiB")),
          tabled(
            "QEMU's CPU on the host (% of one core)",
            hostCell("qemuCpuPercent", "%"),
          ),
        ]
      : []),
    ...measureTables(rows, expected),
    programTables(rows),
    ...threadTables(rows),
    hardware(rows),
  ].join("\n\n");
};
