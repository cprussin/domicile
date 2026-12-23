---
"@domicile-desktop/engine": patch
"domicile": patch
---

A program that connects to the engine's command socket and then sends nothing, or never reads its reply, no longer keeps every later `domicile` command waiting.
