---
"@domicile-desktop/engine": patch
"domicile": patch
---

An app that makes calls faster than the compositor reads them no longer grows the engine's memory without limit; past 64 MiB waiting, its calls fail.
