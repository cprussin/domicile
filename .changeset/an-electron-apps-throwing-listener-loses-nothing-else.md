---
"@domicile-desktop/app-host-electron": patch
"domicile": patch
---

An Electron app whose listener throws still gets the engine's other messages, the desktop's display and lock changes, and its start: pages no longer load forever, a `ready` listener that throws no longer closes the app, and a `suspend` listener that throws no longer delays every later sleep.
