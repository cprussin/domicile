// The session's preload guard-electron-node.sh gives windows 1 to 3 ahead of
// their own preload.js, which runs though this one throws, as in Electron.
globalThis.guardSession = true;
throw new Error("the session's preload failed, as it should");
