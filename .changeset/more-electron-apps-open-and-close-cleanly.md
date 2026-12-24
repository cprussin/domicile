---
"@domicile-desktop/app-host-electron": patch
"@domicile-desktop/launch": patch
"domicile": patch
---

More of Electron works in apps: the zoom, developer tools, spelling and About menu roles in any case, `loadFile`'s options, `loadURL`'s user agent, a window's `title` property, `setSSLConfig`, an app given as its own directory, and more kinds of PNG. An app told to stop with SIGTERM, SIGINT or SIGHUP quits, closing its windows first.
