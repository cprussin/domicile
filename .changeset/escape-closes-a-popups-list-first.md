---
"@domicile-desktop/engine": minor
"@domicile-desktop/manganese-bar-module-tray": patch
"domicile": patch
---

Escape in an extension's popup closes an open `<select>` list first, then the popup. The popup's `<webview>` fires `domicile-guest-keydown` for an Escape its page did not use or, when it hangs, did not answer.
