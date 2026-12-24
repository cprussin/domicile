---
"@domicile-desktop/engine": patch
"domicile": patch
---

A busy shell that gives a browser window the focus right after a click can still focus its own fields. The engine no longer follows a focus change older than the shell's own.
