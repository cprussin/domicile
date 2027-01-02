// The agents' pointers the harness draws near the edges of two monitors.

/** An agent's pointer, and the monitor it is on. */
export type AgentPointer = {
  /** The agent's name, drawn beside its pointer. */
  agent: string;
  /** Where it points, in the desk's pixels. */
  at: { x: number; y: number };
  /** Names it in the harness's command line and the story's `pointer` arg. */
  id: string;
  /** The monitor `at` is on. */
  on: keyof typeof MONITORS;
};

/** A laptop, and a lower, narrow monitor on its right, turned on its side. */
export const MONITORS = {
  laptop: { height: 600, width: 1024, x: 0, y: 0 },
  turned: { height: 960, width: 540, x: 1024, y: 200 },
};

const LONG_NAME = "Claude Code on the infrastructure monorepo";

export const AGENT_POINTERS: readonly AgentPointer[] = [
  {
    agent: "Claude Code",
    at: { x: 500, y: 300 },
    id: "pointer-middle",
    on: "laptop",
  },
  {
    agent: "Claude Code",
    at: { x: 980, y: 300 },
    id: "pointer-before-next-monitor",
    on: "laptop",
  },
  {
    agent: "Claude Code",
    at: { x: 1023, y: 599 },
    id: "pointer-last-corner",
    on: "laptop",
  },
  {
    agent: "Claude Code",
    at: { x: 1024, y: 200 },
    id: "pointer-first-corner",
    on: "turned",
  },
  {
    agent: LONG_NAME,
    at: { x: 1294, y: 1150 },
    id: "pointer-long-name",
    on: "turned",
  },
];
