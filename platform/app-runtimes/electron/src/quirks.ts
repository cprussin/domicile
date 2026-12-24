// What differs between the Electron apps `electron-host` runs, keyed by the
// app's `package.json` name, so a new app needs no new package. See
// "Apps inspected" in `docs/architecture/ELECTRON-APPS.md`.

export type Quirks = {
  /**
   * Why the app can't run on the engine, following its name: the host gives
   * up before its main runs, and the app doesn't open.
   */
  readonly unsupported?: string;
};

const QUIRKS: Readonly<Record<string, Quirks>> = {
  // ChatGPT throws at start unless `app.showTaskManager` exists, and goes on
  // to call Owl's own APIs (`app.isRuntimeFeatureEnabled`,
  // `webContents.setAgentActive`, `_createWebViewAdoptionLease`).
  "openai-codex-electron": {
    unsupported:
      "needs OpenAI's own build of Electron, Owl, and refuses to start on any other",
  },
};

/** What the app named `name` in its `package.json` needs done its way. */
export const quirksOf = (name: string): Quirks => QUIRKS[name] ?? {};
