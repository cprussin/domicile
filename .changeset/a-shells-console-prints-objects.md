---
"@domicile-desktop/engine": patch
"@domicile-desktop/sdk": patch
"domicile": minor
---

`console.log` of an object in a shell prints its contents in `domicile logs`, where it printed `[object Object]`. A getter isn't run, and DevTools shows the object as before.
