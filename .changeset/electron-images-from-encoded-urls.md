---
"domicile": patch
"@domicile-desktop/app-host-electron": patch
---

`nativeImage` reads percent-encoded `data:` URLs, and a bitmap in a buffer longer than it, as Electron does.
