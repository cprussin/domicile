---
"@domicile-desktop/own-screen": minor
"@domicile-desktop/app-settings": minor
"@domicile-desktop/builder": minor
"@domicile-desktop/compositor": minor
"@domicile-desktop/engine": minor
"@domicile-desktop/host": minor
"@domicile-desktop/launch": minor
"@domicile-desktop/protocol": minor
"@domicile-desktop/sdk": minor
"@domicile-desktop/sdk-component-library": minor
"@domicile-desktop/sdk-vite": minor
"@domicile-desktop/shell-gallery": minor
"@domicile-desktop/manganese": minor
"domicile": minor
---

A shell can list single websites to use as the user, in `domicile.sites` of its `package.json`. The user gets one switch for each, and the shell reaches no other. `read-pages` is gone: `signed-in-pages` covers it, since a shell that can do one can do the other. `domicile.permissions.ask()` and `allows()` take a `site`.
