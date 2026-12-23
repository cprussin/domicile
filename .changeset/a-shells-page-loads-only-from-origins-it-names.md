---
"@domicile-desktop/builder": patch
"@domicile-desktop/control": patch
"@domicile-desktop/engine": patch
"@domicile-desktop/launch": patch
"@domicile-desktop/manganese": patch
"@domicile-desktop/sdk-vite": patch
"@domicile-desktop/manganese-launcher": patch
"@domicile-desktop/sdk": patch
"@domicile-desktop/system-media": patch
"domicile": patch
---

A shell's page and its workers load only from the shell's own files, the user's files and the origins its `package.json` names in `domicile.origins`. A `<webview>`'s `favicon` is the icon as a `data:` URL.
