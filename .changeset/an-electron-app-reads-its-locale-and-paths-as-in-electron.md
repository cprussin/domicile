---
"@domicile-desktop/app-host-electron": patch
"domicile": patch
---

An Electron app's `app.getLocale()` is the language of Chromium's own text, `de` for `LANG=de_DE.UTF-8` and `en-US` for `C.UTF-8`. `getPath("logs")`, `"sessionData"` and `"crashDumps"` follow `userData` until the app sets them, and `app.exit()` says `quit` with its code.
