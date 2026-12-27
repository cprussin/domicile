---
"@domicile-desktop/app-host-electron": patch
"domicile": patch
---

What a page sends an Electron app's main process reaches it as the app's own values, not proxies: `util.types` knows a `Map`, and a worker's `postMessage` or `structuredClone` takes it.
