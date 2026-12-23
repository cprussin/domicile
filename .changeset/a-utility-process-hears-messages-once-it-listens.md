---
"@domicile-desktop/app-host-electron": patch
---

An Electron app's utility process gets every message sent before its module listens on `process.parentPort`, as on Electron. A module that listened after it loaded lost them, and one that awaited its first message as it loaded never started.
