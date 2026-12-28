---
"@domicile-desktop/engine": patch
"domicile": patch
---

In an Electron app, a Map or Set that holds a function no longer crosses the contextBridge, and a function exposed by itself has its window as `this`, as in Electron.
