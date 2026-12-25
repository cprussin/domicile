---
"@domicile-desktop/app-host-electron": patch
"domicile": patch
---

Electron apps that register an old-style `file:` handler, such as r2modman, show their own page instead of an error.
