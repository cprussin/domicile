---
"@domicile-desktop/app-host-electron": patch
"domicile": patch
---

An Electron app's own requests (`net`, `session.fetch`, `WebSocket`, a utility process's `net`) go by its session as its pages do, as in Electron: `setCertificateVerifyProc` is asked about each server, and they take the proxy of `session.setProxy` or `app.setProxy`, over HTTP, HTTPS or SOCKS. A `ClientRequest`'s `login` signs in to a proxy that asks. A certificate check that throws or never answers leaves its connection waiting.
