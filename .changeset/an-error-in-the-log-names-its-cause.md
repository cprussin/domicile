---
"@domicile-desktop/engine": patch
"@domicile-desktop/sdk": patch
"domicile": patch
---

An error the SDK's `logger` writes comes with what caused it. An error inside an object says its message, where it was `{}`, and an object JSON can't hold no longer makes logging it throw.
