---
"@domicile-desktop/app-host-electron": patch
"domicile": patch
---

An Electron app opened twice while it starts for the first time keeps all its files. Its extracted copies under `~/.cache/domicile/electron` are deleted once it hasn't started from them for 30 days, such as those of versions since updated.
