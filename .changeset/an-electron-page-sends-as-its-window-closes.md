---
"@domicile-desktop/engine": patch
"domicile": patch
---

An Electron app gets what its page sends from `pagehide` and `unload` as its window closes. The window now closes once those have run, or after 500 ms.
