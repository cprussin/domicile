---
"domicile": patch
"@domicile-desktop/sdk": minor
"@domicile-desktop/manganese-portal-dialog": patch
"@domicile-desktop/manganese-portal-dialog-screen-cast": patch
"@domicile-desktop/manganese-portal-dialog-screenshot": patch
---

The screenshot, color and screen cast pickers open before the desk's picture is
encoded, and show it loading. `FrozenDesk.frame` is `undefined` until the
request comes again with it.
