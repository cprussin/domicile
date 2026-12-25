---
"@domicile-desktop/app-host-electron": patch
"domicile": patch
---

An Electron app's `session.fetch` keeps the cookies each redirect sets and sends them on, and heeds `credentials`. `net.fetch` goes by the default session's cookies, and `net.request` by those of its `session`, its `partition` or the default session when given `useSessionCookies` or `credentials`. Its `end` and `write` take a callback in place of a chunk or an encoding, and a GET ended with an empty chunk goes out.
