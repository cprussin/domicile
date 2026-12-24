---
"@domicile-desktop/engine": patch
"@domicile-desktop/sdk": patch
"domicile": patch
---

A process's `exited` and a watch's `ended` settle after the shell cancels their stream. They stayed pending, and an uncaught error was logged.
