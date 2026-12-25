---
"@domicile-desktop/app-host-electron": patch
"domicile": patch
---

An Electron app reads the clipboard with wl-clipboard 2.2.0 and later: a type the copy doesn't hold gives an empty image, string or buffer instead of an error. Text read as a `ClipboardItem` or with `readBuffer` gets no newline added.
