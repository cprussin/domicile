---
"@domicile-desktop/engine": patch
"@domicile-desktop/sdk": patch
"domicile": patch
---

A page's questions (`domicile-prompt`) wait for each other: a second one no longer answers the first no. Reloading a page a form posted to twice, then saying yes, reloads it.
