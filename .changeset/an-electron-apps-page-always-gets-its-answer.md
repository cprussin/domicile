---
"@domicile-desktop/app-host-electron": patch
"domicile": patch
---

A page of an Electron app gets an error when its `sendSync` listener throws or an `invoke` answers with what can't be sent, instead of waiting forever. Messages on a channel named `error` arrive.
