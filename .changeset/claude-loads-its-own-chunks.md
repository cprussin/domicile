---
"domicile": patch
"@domicile-desktop/app-host-electron": patch
"@domicile-desktop/sandbox": patch
---

Claude Desktop 19.56994 opens: the sandbox knows an app's files that the app loads with its own loader. An app that hides its own output still says in the log why it didn't open.
