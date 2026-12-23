---
"@domicile-desktop/app-host-electron": patch
"domicile": patch
---

Quitting an Electron app closes its windows first, so an editor asks about unsaved files and saves its state. The app stays open when one of its windows does, or when it prevents `will-quit` to finish its shutdown.
