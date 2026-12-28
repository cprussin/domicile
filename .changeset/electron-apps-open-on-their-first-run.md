---
"@domicile-desktop/engine": patch
"@domicile-desktop/app-host-electron": patch
"@domicile-desktop/launch": patch
"domicile": patch
---

An Electron app with its own URL scheme opens on its first run. The engine registers the scheme as the app asks, so the desktop no longer has to restart first.
