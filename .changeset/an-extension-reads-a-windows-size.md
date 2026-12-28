---
"domicile": patch
"@domicile-desktop/engine": patch
---

An extension that asks for a window's size gets it: `width` and `height` were missing from `chrome.windows`, so one that centers a popup over its window could not.
