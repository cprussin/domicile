---
"domicile": patch
"@domicile-desktop/app-host-electron": patch
---

`session.setProxy` and `app.setProxy` reject in an Electron app that names a
proxy, which Domicile doesn't use yet. They resolved, and the app's pages went
out directly from an app that showed itself as proxied.
