---
"domicile": patch
---

An Electron app's `session.setCertificateVerifyProc` is now asked about each
certificate its pages' connections meet, and has the last word, as in Electron.
It was ignored before.
