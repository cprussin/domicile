---
"@domicile-desktop/launch": patch
"domicile": patch
---

When the engine or compositor freezes and Domicile restarts it, its core dump is no longer cut short if writing it takes over 5 seconds.
