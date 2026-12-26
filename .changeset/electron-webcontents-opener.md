---
"@domicile-desktop/app-host-electron": patch
---

An Electron app's window opened by a page's `window.open` has `webContents.opener`, the opening window's main frame, and a window the app made has `null`, as in Electron.
