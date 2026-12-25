---
"@domicile-desktop/app-host-electron": patch
"@domicile-desktop/manganese-browser": patch
"@domicile-desktop/manganese-window-management": patch
"@domicile-desktop/sdk": patch
"domicile": patch
---

An Electron app's hidden menu items keep their shortcuts, as in Electron: `appMenuShortcuts` from `@domicile-desktop/sdk/app-menu-shortcuts` reads them for `acceleratedBy`. `CmdOrCtrl+Plus` matches Ctrl+Shift+= on a US keyboard, and an accelerator such as `CmdOrCtrl+?` works and shows its keys.
