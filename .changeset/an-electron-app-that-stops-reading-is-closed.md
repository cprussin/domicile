---
"@domicile-desktop/engine": patch
"domicile": patch
---

An Electron app that hangs no longer fills the desktop's memory with its pages' events: the engine closes its connection, which ends the app, once more than 1 GiB waits for it, and logs why.
