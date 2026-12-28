---
"domicile": patch
---

An Electron app's `session.webRequest` listeners now see and change every header
of a request, as in Electron: cookies, CORS headers and preflights. An app that
lets its page read another site's answers this way now works, and
`onHeadersReceived` may redirect.
