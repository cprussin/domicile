---
"@domicile-desktop/app-host-electron": patch
"domicile": patch
---

An app its package runs as `electron <folder>`, as nixpkgs does T3 Code, gets what Electron says there: `app.isPackaged` is false, `process.defaultApp` is true and `process.argv` has the folder.
