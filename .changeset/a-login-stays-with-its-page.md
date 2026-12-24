---
"@domicile-desktop/engine": patch
"@domicile-desktop/sdk": patch
"domicile": patch
---

Filling an app's login is safer:

- `<webview>`'s `fillLogin()` types only in the page `loginForm()` found the form in. After the page goes to another site it resolves `false`.
- The login form `askForLogin()` shows waits for the user's own edits to be submitted: a click on another field, a drop, a cut or an undo no longer sends it half done.
