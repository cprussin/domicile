// The names Electron answers `require` and `import` of its own module by.

const NAMES = [
  "electron",
  "electron/common",
  "electron/main",
  "electron/renderer",
  "electron/utility",
];

/**
 * `electron` under each of its names. Electron answers all of them in every
 * process: they differ only in the types they give.
 */
export const underElectronNames = (
  electron: object,
): Readonly<Record<string, object>> =>
  Object.fromEntries(NAMES.map((name) => [name, electron]));
