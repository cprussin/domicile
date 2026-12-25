---
"@domicile-desktop/sdk-vite": patch
"domicile": patch
---

`shellBuild` leaves a stylesheet imported with `?url` in a file of its own, instead of applying it from the start and deleting the file its address names.
