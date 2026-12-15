---
"domicile": patch
"@domicile-desktop/app-host-electron": patch
"@domicile-desktop/benchmarks": patch
---

An Electron app's `webContents.opener` is the main frame of the page whose `window.open` made the window, and `null` for windows the app made itself, as in Electron. VSCodium reads it for every new window, which Domicile warned about before.
