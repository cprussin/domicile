---
"domicile": patch
"@domicile-desktop/app-host-electron": patch
---

An Electron app's host keeps to Electron in three more places: `getURL()` and a
frame's `url` are the document's until another commits, `shell.openExternal`
refuses what is not an address, and a window a page opens keeps its opener's
default sandbox.
