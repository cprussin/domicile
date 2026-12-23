---
"@domicile-desktop/engine": patch
"domicile": patch
---

An Electron app that sends or reads thousands of messages without a pause no longer holds the browser's network thread, or risks overflowing its stack.
