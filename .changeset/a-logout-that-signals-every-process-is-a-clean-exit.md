---
"@domicile-desktop/engine": patch
"domicile": patch
---

A logout that signals every process at once ends the engine cleanly, so the next login does not count a crash or lose the last page data.
