---
"@domicile-desktop/app-host-electron": patch
"domicile": patch
---

What an Electron app answers through `registerStringProtocol`, `registerBufferProtocol`, `registerStreamProtocol` and their `intercept` forms is HTML in UTF-8 unless the answer says otherwise. An `error`, or a file that isn't there, fails the request instead of answering 404 or 500. `registerHttpProtocol` sends the page's method and headers, and `uploadData`.
