---
"@domicile-desktop/engine": patch
"domicile": patch
---

Electron apps that use what Node 25 and 26 removed (`buffer.SlowBuffer`, `fs.R_OK` and the like, and the `_stream_*` modules) no longer stop as they start.
