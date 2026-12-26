---
"@domicile-desktop/app-host-electron": patch
"domicile": patch
---

An Electron app's window opened by a page's `window.open` has `webContents.opener`, the opening window's main frame, until that window closes. A noopener window, a link's, a middle click's and a window the app made have `null`, as in Electron.
