---
"domicile": patch
"@domicile-desktop/app-host-electron": patch
---

An Electron app's `webRequest` listeners get no frame for a request whose page another has replaced, instead of the new page.
