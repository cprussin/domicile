// The `components` of castLabs' Electron, a build with Widevine that apps
// playing protected media ship with, such as TIDAL Hi-Fi. There an app waits
// on it to download Widevine. Here the engine downloads and updates Widevine
// itself, for every page, so there is nothing to wait for or to list.

/** castLabs' `components`, with none for the app to manage. */
export const components = {
  status: () => ({}),
  updatesEnabled: false,
  whenReady: async () => [],
};
