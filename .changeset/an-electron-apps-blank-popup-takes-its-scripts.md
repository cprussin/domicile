---
"domicile": patch
---

An Electron app's `executeJavaScript` and `insertCSS` work in an `about:blank`
window its page opened, and the window's `did-finish-load` and `ready-to-show`
come. The calls never settled.
