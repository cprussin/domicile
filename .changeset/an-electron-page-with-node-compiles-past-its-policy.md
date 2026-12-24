---
"@domicile-desktop/engine": patch
"domicile": patch
---

An Electron page with Node.js compiles WebAssembly whatever its Content Security Policy says, and requires `electron/main`, as in Electron. Session's page needs both.
