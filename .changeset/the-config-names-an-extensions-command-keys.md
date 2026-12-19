---
"@domicile-desktop/sdk": minor
"domicile": minor
---

The config accepts and checks `extensions.settings.<id>.commands`: keys for an extension's commands by command name, in Chrome's spelling such as `Ctrl+Shift+K`, or `""` for none. It refuses keys Chrome cannot bind. The compositor sends them to the engine, which does not apply them yet: the commands keep the keys Chrome gave them.
