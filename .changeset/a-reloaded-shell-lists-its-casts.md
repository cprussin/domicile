---
"@domicile-desktop/sdk": minor
"@domicile-desktop/miracast": patch
"@domicile-desktop/manganese-bar-module-cast": patch
"domicile": patch
---

`casting(domicile).resume(backend)` lists the casts a page before this one started, and the cast bar item calls it. A `CastBackend` may have `resume`, and the Miracast service answers `Casts`. `engineCast` is one backend per desktop and mode.
