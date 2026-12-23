---
"@domicile-desktop/app-host-electron": patch
"domicile": patch
---

An Electron app's helper processes end when the app's main process is killed or crashes. VSCodium's extension host stayed behind, using most of a processor core and over a gigabyte of memory.
