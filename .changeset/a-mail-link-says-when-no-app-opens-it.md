---
"@domicile-desktop/engine": patch
"@domicile-desktop/sdk": patch
"domicile": patch
---

A `mailto:` link in a page, or one its site may open unasked, fires `domicile-external-app` when no installed application opens it, so the shell can say so. It did nothing.
