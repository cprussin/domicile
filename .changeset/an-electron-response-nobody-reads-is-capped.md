---
"@domicile-desktop/engine": patch
"domicile": patch
---

An Electron app's protocol handler that streams faster than its page reads no longer fills the desktop's memory: the load fails once more than 1 GiB waits, and the log says why.
