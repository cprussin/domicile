---
"@domicile-desktop/app-host-electron": patch
"domicile": patch
---

An Electron app reads an empty clipboard after two seconds when the app that owns the copy has hung, instead of hanging with it.
