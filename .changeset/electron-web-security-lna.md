---
"@domicile-desktop/engine": patch
"domicile": patch
---

Allow Local Network Access checks to pass on Electron windows created with `webSecurity: false`, so apps that load a remote HTTPS UI and talk to a local server (such as Stremio Enhanced) are not blocked by a `LoopbackNetwork` embargo.
