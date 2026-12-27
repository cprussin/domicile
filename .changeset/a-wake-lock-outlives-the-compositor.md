---
"@domicile-desktop/engine": patch
"domicile": patch
---

A page's screen wake lock is taken again from the next compositor when one restarts, so the screen stays on. When a second desk takes over or exits, the other one lets go of the lock, so it still blanks.
