---
"domicile": patch
"@domicile-desktop/app-host-electron": patch
---

An Electron app's `clearStorageData` clears the storages it knows and skips the
rest, as in Electron, so signing out works in an app that still names
`appcache`. One unknown name kept everything.
