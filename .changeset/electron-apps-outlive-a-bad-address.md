---
"@domicile-desktop/app-host-electron": patch
"domicile": patch
---

An Electron app's `loadURL` of what is no address fails with `ERR_INVALID_URL` and says `did-fail-load`, as in Electron, and the app keeps its window.
