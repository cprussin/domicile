import { NO_DOMAINS } from "./domain.ts";

/** Every name Electron answers with its `electron` module, in any process. */
const ELECTRON_NAMES = [
  "electron",
  "electron/common",
  "electron/main",
  "electron/renderer",
  "electron/utility",
];

/** Node's modules the host gives the app its own of. */
const NODE_STAND_INS = { domain: NO_DOMAINS, "node:domain": NO_DOMAINS };

/** The modules an app's process gets from the host, by name. */
export const servedModules = (
  electron: object,
): Readonly<Record<string, object>> => ({
  ...NODE_STAND_INS,
  ...Object.fromEntries(ELECTRON_NAMES.map((name) => [name, electron])),
});
