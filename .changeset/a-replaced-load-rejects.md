---
"domicile": patch
"@domicile-desktop/app-host-electron": patch
---

In an Electron app, a `loadURL` that another load or a link replaces rejects
with `ERR_ABORTED`, as in Electron. It resolved once the other page loaded.
