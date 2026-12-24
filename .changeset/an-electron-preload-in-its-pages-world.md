---
"@domicile-desktop/app-host-electron": patch
"@domicile-desktop/engine": patch
"domicile": patch
---

An Electron app's sandboxed window with `contextIsolation: false` opens, as Figma for Linux's does. Its preload runs in its page's own world, as Electron runs it.
