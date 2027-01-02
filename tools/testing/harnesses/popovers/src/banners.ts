// The banners the harness draws on a window the user took from an agent.

/** A banner, and the window it is on. */
export type WindowBanner = {
  /** The agent's name, which the banner's words and Stop button hold. */
  agent: string;
  /** Names it in the harness's command line and the story's `banner` arg. */
  id: string;
  /** The window's width, in pixels. */
  width: number;
};

const LONG_NAME = "Claude Code on the infrastructure monorepo";

export const BANNERS: readonly WindowBanner[] = [
  { agent: "Claude Code", id: "give-back-900", width: 900 },
  { agent: "Claude Code", id: "give-back-260", width: 260 },
  { agent: LONG_NAME, id: "give-back-900-long-name", width: 900 },
  { agent: LONG_NAME, id: "give-back-420-long-name", width: 420 },
  { agent: LONG_NAME, id: "give-back-260-long-name", width: 260 },
];
