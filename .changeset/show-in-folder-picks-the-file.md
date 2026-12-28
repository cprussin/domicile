---
"@domicile-desktop/app-files": minor
"@domicile-desktop/app-host-electron": patch
"@domicile-desktop/manganese-bar-module-downloads": patch
"@domicile-desktop/sdk": minor
"domicile": minor
---

"Show in folder" picks the file in Files: from Electron apps, manganese's downloads, any app that asks `org.freedesktop.FileManager1`, and `domicile open --in-folder <file>`. A shell asks with `domicile.apps.showInFolder(path)`.
