---
"@domicile-desktop/sdk": patch
"@domicile-desktop/manganese": patch
"@domicile-desktop/app-host-electron": patch
"@domicile-desktop/app-history": patch
"domicile": patch
---

Code reaches the page's globals by name instead of handing them around: a
logger calls the console, the shell reads its pixel ratio and the history
app listens for focus on the window directly, and an Electron app's
`app.commandLine` reads the command line it was given. Nothing changes in
what is logged, shown or read.
