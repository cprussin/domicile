---
"@domicile-desktop/engine": patch
"@domicile-desktop/sdk": patch
"domicile": patch
---

`browser.pressTarget` presses nothing once the page or iframe its `ref` came from shows another document, and `view.loginForm()` finds no form in another site's frame that has no https address. A script connected through `domicile debug-pipe` can no longer turn off certificate checks.
