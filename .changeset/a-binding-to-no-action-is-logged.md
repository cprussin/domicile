---
"@domicile-desktop/manganese": patch
"@domicile-desktop/sdk": patch
"domicile": patch
---

A chord bound to no action, such as `nightLight` in place of `nightLight()`, is logged and left out, and `domicile send-shell` and `domicile list-bindings` keep working. `runManganese` logs an option it doesn't have.
