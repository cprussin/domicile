---
"@domicile-desktop/app-host-electron": patch
"domicile": patch
---

Electron apps on Domicile:

- A message box shows when the app has hidden its windows, such as to its tray.
- An app whose `quit` listener throws still exits.
- `net.request` says when the connection is lost partway through a response, and tells of each redirect with its headers.
- A program kept beside the app's archive stays executable.
- A session hears of the spelling dictionaries already loaded when the app starts.
