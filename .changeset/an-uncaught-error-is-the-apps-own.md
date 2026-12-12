---
"domicile": patch
"@domicile-desktop/sandbox": patch
---

An uncaught error or rejection in a sandboxed Bun process goes to the process's own listeners, as in plain Bun, so an Electron app keeps running past one as it does on Electron: SES's own handler exited, which closed VSCodium a few seconds after it opened.
