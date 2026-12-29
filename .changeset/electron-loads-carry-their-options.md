---
"@domicile-desktop/app-host-electron": patch
"@domicile-desktop/engine": patch
"domicile": patch
---

Electron apps' `loadURL` honors `httpReferrer`, `postData`, `extraHeaders` and `baseURLForDataURL`, which were left out with a warning, and aborting `dialog.showMessageBox`'s `signal` closes the box and resolves it as canceled.
