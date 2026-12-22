---
"@domicile-desktop/engine": patch
"domicile": patch
---

More popular Electron apps run on the desktop's engine. Preloads get the modules and globals Electron gives them, `webUtils.getPathForFile` and `webFrame.executeJavaScript`; a page with Node gets `shell`, `clipboard` and its session's preloads; `webSecurity: false` and a page's reads from files work as in Electron; IPC carries what a structured clone does; a message box can show before any window; a page's web notifications show; and known apps' schemes register from the first start.
