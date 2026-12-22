---
"@domicile-desktop/launch": patch
"domicile": patch
---

`domicile` commands no longer wait for a shell that is loading. A shell loaded while the first one is still building stays, instead of being replaced once the build ends.
