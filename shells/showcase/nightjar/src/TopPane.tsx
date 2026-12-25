import type { Machine } from "./useMachine";

/** How wide a meter is, in characters. */
const METER = 10;

/** One graph column, and the dots in one of its rows, in CSS pixels. */
const COLUMN = 5;
const GRAPH_HEIGHT = 100;

/** What the machine and the desk's windows use now. */
export const TopPane = ({ machine }: { machine: Machine | undefined }) =>
  machine === undefined ? (
    <p className="dim">reading...</p>
  ) : (
    <div className="top">
      <Graph values={machine.history} />
      <pre className="meters">
        {[
          meter("cpu", machine.cpu),
          meter("mem", machine.memory),
          meter("swap", machine.swap),
          `net   down ${rate(machine.network.down)}`,
          `        up ${rate(machine.network.up)}`,
        ].join("\n")}
      </pre>
      <pre className="processes">
        <b>{"  PID   CPU%    MEM  COMMAND\n"}</b>
        {machine.programs
          .map(
            ({ cpu, megabytes, name, pid }) =>
              `${`${pid}`.padStart(5)}  ${cpu.toFixed(1).padStart(5)}  ${`${megabytes}M`.padStart(5)}  ${name}`,
          )
          .join("\n")}
      </pre>
    </div>
  );

const meter = (name: string, percent: number): string => {
  const filled = Math.round((percent / 100) * METER);
  return `${name.padEnd(5)} ${"█".repeat(filled)}${"░".repeat(METER - filled)} ${`${percent}%`.padStart(4)}`;
};

const rate = (bytes: number): string =>
  bytes < 1_000_000
    ? `${Math.round(bytes / 1000)}K`.padStart(6)
    : `${(bytes / 1_000_000).toFixed(1)}M`.padStart(6);

/** Percents as columns of dots, the newest on the right. */
const Graph = ({ values }: { values: readonly number[] }) => (
  <svg
    aria-hidden="true"
    className="graph"
    height={GRAPH_HEIGHT}
    viewBox={`${-COLUMN * values.length} 0 ${COLUMN * values.length} ${GRAPH_HEIGHT}`}
    width={COLUMN * values.length}
  >
    <path
      d={values
        .flatMap((value, index) =>
          Array.from(
            {
              length: Math.max(
                1,
                Math.round(((value / 100) * GRAPH_HEIGHT) / COLUMN),
              ),
            },
            (_, dot) =>
              `M${COLUMN * (index - values.length) + 1} ${GRAPH_HEIGHT - COLUMN * dot - 4}h3v3h-3z`,
          ),
        )
        .join("")}
      fill="currentColor"
    />
  </svg>
);
