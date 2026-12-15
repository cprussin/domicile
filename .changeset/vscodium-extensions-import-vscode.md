---
"domicile": patch
"@domicile-desktop/app-host-electron": patch
---

VS Code's ES module extensions (GitHub, Markdown) activate under Domicile's Electron: an import of a package Bun can't find, such as `vscode`, goes where the app's `module.registerHooks` resolve hook answers.
