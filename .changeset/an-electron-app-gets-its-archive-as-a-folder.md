---
"domicile": patch
"@domicile-desktop/app-host-electron": patch
---

Camunda Modeler gets past its loading screen and shows all its menus: an Electron app started with its own archive as an argument sees a folder there, and a menu item's icon may be null, as on Electron.
