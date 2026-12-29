---
"domicile": patch
"@domicile-desktop/engine": patch
---

A page is told its own window's size and place in `outerWidth`, `outerHeight`, `screenX` and `screenY`, not the whole desktop's. Sites that compare them with the page's size no longer take a window beside another for open developer tools.
