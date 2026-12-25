---
"@domicile-desktop/app-host-electron": patch
"domicile": patch
---

`nativeImage` reads the pixels of a 4K PNG in about half a second instead of four, while the app's main process waits.
