---
"@domicile-desktop/engine": patch
"@domicile-desktop/app-host-electron": patch
"domicile": patch
---

An Electron app that streams a file or video to its page through its own protocol sends it as fast as the page reads it, and stops when the page leaves. It used to send everything at once, which the engine kept in memory, and went on after the page left.
